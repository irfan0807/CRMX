import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { Employee, FeedbackRequest, FeedbackType, Notification } from '@super-crm/database';
import { validate } from '../middleware/validate';
import { hasPermission, requirePermissions, AuthRequest } from '../middleware/auth';
import { BadRequestError, ForbiddenError, NotFoundError } from '../middleware/errorHandler';
import { assertInCompany, ownAndTeamIds, seesWholeCompany } from '../services/access-scope';

// Mounted under /performance/feedback, behind authenticate.
const router: ReturnType<typeof Router> = Router();

const NAME = 'firstName lastName employeeNumber avatar';
const ABOUT = { path: 'employee', select: NAME };
const FROM = { path: 'responder', select: NAME };

/**
 * @swagger
 * /performance/feedback/to-answer:
 *   get:
 *     tags: [Performance]
 *     summary: Feedback I have been asked to give
 *     security:
 *       - bearerAuth: []
 */
router.get('/to-answer', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) return res.json([]);
  res.json(await FeedbackRequest.find({ tenantId: req.user!.tenantId, responderId: req.user!.employeeId, status: 'PENDING' })
    .sort({ dueDate: 1 }).populate(ABOUT));
});

/**
 * @swagger
 * /performance/feedback/received:
 *   get:
 *     tags: [Performance]
 *     summary: Feedback about me. Colleagues' and reports' names are left out.
 *     security:
 *       - bearerAuth: []
 */
router.get('/received', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) return res.json([]);
  const rows = await FeedbackRequest.find({ tenantId: req.user!.tenantId, employeeId: req.user!.employeeId, status: 'SUBMITTED' })
    .sort({ submittedAt: -1 }).limit(50).populate(FROM);
  res.json(rows.map((row: any) => ({
    id: String(row._id),
    type: row.type,
    rating: row.rating,
    strengths: row.strengths,
    improvements: row.improvements,
    submittedAt: row.submittedAt,
    // People answer more openly when their name isn't on it; a manager's or your own is no secret.
    from: ['MANAGER', 'SELF'].includes(row.type) && row.responder ? { firstName: row.responder.firstName, lastName: row.responder.lastName } : null,
  })));
});

/**
 * @swagger
 * /performance/feedback:
 *   get:
 *     tags: [Performance]
 *     summary: Feedback requests and answers (HR for everyone, managers for their team)
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  requirePermissions('performance:write'),
  validate([query('employeeId').optional().isMongoId()]),
  async (req: AuthRequest, res) => {
    const where: Record<string, any> = { $and: [{ tenantId: req.user!.tenantId }] };
    if (!seesWholeCompany(req, 'performance')) {
      const me = req.user!.employeeId;
      // A manager doesn't see here who said what about the manager themselves.
      where.$and.push({ employeeId: { $in: (await ownAndTeamIds(req)).filter((id) => id !== me) } });
    }
    if (req.query.employeeId) where.$and.push({ employeeId: req.query.employeeId });
    res.json(await FeedbackRequest.find(where).sort({ createdAt: -1 }).limit(200).populate([ABOUT, FROM]));
  },
);

/**
 * @swagger
 * /performance/feedback:
 *   post:
 *     tags: [Performance]
 *     summary: Ask someone for feedback about an employee
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  requirePermissions('performance:write'),
  validate([
    body('employeeId').isMongoId(),
    body('responderId').isMongoId(),
    body('type').isIn(FeedbackType as unknown as string[]),
    body('dueDate').isISO8601(),
    body('question').optional({ values: 'falsy' }).isString().isLength({ max: 1000 }),
  ]),
  async (req: AuthRequest, res) => {
    const { employeeId, responderId, type, dueDate, question } = req.body;
    const tenantId = req.user!.tenantId;
    if (!hasPermission(req, 'performance:manage')
      && (employeeId === req.user!.employeeId || !(await ownAndTeamIds(req)).includes(employeeId))) {
      throw new ForbiddenError('You can ask for feedback about people on your team');
    }
    await assertInCompany(Employee, tenantId, employeeId, 'Employee', { deletedAt: null });
    await assertInCompany(Employee, tenantId, responderId, 'The person to ask', { deletedAt: null });
    if ((type === 'SELF') !== (employeeId === responderId)) {
      throw new BadRequestError(type === 'SELF' ? 'A self assessment is answered by the employee' : 'Choose a self assessment to ask someone about themselves');
    }
    if (await FeedbackRequest.exists({ tenantId, employeeId, responderId, status: 'PENDING' })) {
      throw new BadRequestError('This person has already been asked and has not answered yet');
    }
    const row = await FeedbackRequest.create({
      tenantId, employeeId, responderId, type, dueDate: new Date(dueDate), question: question || undefined, requestedById: req.user!.id,
    } as any);
    const [about, responder]: any[] = await Promise.all([
      Employee.findOne({ _id: employeeId, tenantId }).select('firstName lastName'),
      Employee.findOne({ _id: responderId, tenantId }).select('_id').populate({ path: 'user', select: '_id' }),
    ]);
    if (responder?.user) {
      await Notification.create({
        tenantId,
        userId: responder.user._id,
        type: 'PERFORMANCE_REVIEW',
        title: 'Feedback requested',
        message: type === 'SELF' ? 'You have been asked to assess your own work' : `You have been asked for feedback about ${about.firstName} ${about.lastName}`,
        data: { entityType: 'feedback_request', entityId: row._id, channels: ['in_app'] },
      });
    }
    res.status(201).json(await row.populate([ABOUT, FROM]));
  },
);

/**
 * @swagger
 * /performance/feedback/{id}/submit:
 *   post:
 *     tags: [Performance]
 *     summary: Give the feedback I was asked for
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/submit',
  validate([
    param('id').isMongoId(),
    body('rating').isInt({ min: 1, max: 5 }),
    body('strengths').isString().trim().isLength({ min: 1, max: 4000 }),
    body('improvements').optional({ values: 'falsy' }).isString().isLength({ max: 4000 }),
  ]),
  async (req: AuthRequest, res) => {
    const done = req.user!.employeeId && await FeedbackRequest.findOneAndUpdate(
      { _id: req.params.id, tenantId: req.user!.tenantId, responderId: req.user!.employeeId, status: 'PENDING' },
      { rating: Number(req.body.rating), strengths: req.body.strengths, improvements: req.body.improvements || undefined, status: 'SUBMITTED', submittedAt: new Date() },
      { new: true },
    ).populate(ABOUT);
    if (!done) throw new NotFoundError('Feedback request not found or already answered');
    res.json(done);
  },
);

/**
 * @swagger
 * /performance/feedback/{id}/cancel:
 *   post:
 *     tags: [Performance]
 *     summary: Withdraw a request that has not been answered
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/cancel', requirePermissions('performance:write'), validate([param('id').isMongoId()]), async (req: AuthRequest, res) => {
  const mine = hasPermission(req, 'performance:manage') ? {} : { requestedById: req.user!.id };
  const row = await FeedbackRequest.findOneAndUpdate(
    { _id: req.params.id, tenantId: req.user!.tenantId, status: 'PENDING', ...mine }, { status: 'CANCELLED' }, { new: true });
  if (!row) throw new NotFoundError('Feedback request not found or already answered');
  res.json(row);
});

export default router;
