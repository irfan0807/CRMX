import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { Employee, Goal, GoalPriority, GoalStatus } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { hasPermission, AuthRequest } from '../middleware/auth';
import { BadRequestError, ForbiddenError, NotFoundError } from '../middleware/errorHandler';
import { ownAndTeamIds, seesWholeCompany } from '../services/access-scope';

// Mounted under /performance/goals, behind authenticate.
const router: ReturnType<typeof Router> = Router();

const PERSON = { path: 'employee', select: 'firstName lastName employeeNumber avatar' };

/** Which people's goals the caller may see: everyone's for HR, otherwise their own and their team's. */
async function scope(req: AuthRequest): Promise<Record<string, unknown>> {
  return seesWholeCompany(req, 'performance') ? {} : { employeeId: { $in: await ownAndTeamIds(req) } };
}

/** Setting or changing someone else's goal is for HR and for that person's managers. */
async function mayManage(req: AuthRequest, employeeId: string): Promise<boolean> {
  if (hasPermission(req, 'performance:manage')) return true;
  return hasPermission(req, 'performance:write') && employeeId !== req.user!.employeeId && (await ownAndTeamIds(req)).includes(employeeId);
}

/** Progress and status always agree: 100% is completed, and completed is 100%. */
function settle(goal: { progress: number; status: string }) {
  if (goal.status === 'CANCELLED') return { ...goal, completedAt: null };
  const done = goal.status === 'COMPLETED' || goal.progress >= 100;
  if (done) return { progress: 100, status: 'COMPLETED', completedAt: new Date() };
  return { progress: goal.progress, status: goal.progress > 0 ? 'IN_PROGRESS' : goal.status, completedAt: null };
}

/**
 * @swagger
 * /performance/goals:
 *   get:
 *     tags: [Performance]
 *     summary: List goals (your own and your team's; everyone's for HR)
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('employeeId').optional().isMongoId(),
    query('status').optional().isIn(GoalStatus as unknown as string[]),
  ]),
  async (req: AuthRequest, res) => {
    const where: Record<string, any> = { $and: [{ tenantId: req.user!.tenantId }, await scope(req)] };
    if (req.query.employeeId) where.$and.push({ employeeId: req.query.employeeId });
    if (req.query.status) where.$and.push({ status: req.query.status });
    res.json(await paginate(Goal, where, Number(req.query.page) || 1, Number(req.query.limit) || 50, { sort: { dueDate: 1 }, populate: PERSON }));
  },
);

/**
 * @swagger
 * /performance/goals:
 *   post:
 *     tags: [Performance]
 *     summary: Set a goal for yourself or, as HR or their manager, for someone else
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  validate([
    body('title').isString().trim().isLength({ min: 1, max: 200 }),
    body('description').optional({ values: 'falsy' }).isString().isLength({ max: 2000 }),
    body('dueDate').isISO8601(),
    body('priority').optional().isIn(GoalPriority as unknown as string[]),
    body('employeeId').optional({ values: 'falsy' }).isMongoId(),
  ]),
  async (req: AuthRequest, res) => {
    const employeeId = String(req.body.employeeId || req.user!.employeeId || '');
    if (!employeeId) throw new BadRequestError('Choose who the goal is for');
    if (employeeId !== req.user!.employeeId && !(await mayManage(req, employeeId))) {
      throw new ForbiddenError('You can set goals for yourself and for your team');
    }
    if (!(await Employee.exists({ _id: employeeId, tenantId: req.user!.tenantId, deletedAt: null }))) throw new NotFoundError('Employee not found');
    const goal = await Goal.create({
      tenantId: req.user!.tenantId,
      employeeId,
      title: req.body.title,
      description: req.body.description || undefined,
      dueDate: new Date(req.body.dueDate),
      priority: req.body.priority || 'MEDIUM',
      createdById: req.user!.id,
    } as any);
    res.status(201).json(await goal.populate(PERSON));
  },
);

/**
 * @swagger
 * /performance/goals/{id}:
 *   put:
 *     tags: [Performance]
 *     summary: Update a goal. Its owner moves progress; HR and managers can change the rest.
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  validate([
    param('id').isMongoId(),
    body('title').optional().isString().trim().isLength({ min: 1, max: 200 }),
    body('description').optional({ values: 'null' }).isString().isLength({ max: 2000 }),
    body('dueDate').optional().isISO8601(),
    body('priority').optional().isIn(GoalPriority as unknown as string[]),
    body('status').optional().isIn(GoalStatus as unknown as string[]),
    body('progress').optional().isInt({ min: 0, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const goal: any = await Goal.findOne({ $and: [{ _id: req.params.id, tenantId: req.user!.tenantId }, await scope(req)] });
    if (!goal) throw new NotFoundError('Goal not found');
    const own = String(goal.employeeId) === req.user!.employeeId;
    const manages = await mayManage(req, String(goal.employeeId));
    if (!own && !manages) throw new ForbiddenError('You can update your own goals and your team\'s');
    const setByMe = String(goal.createdById) === req.user!.id;
    const { title, description, dueDate, priority, status, progress } = req.body;
    if ([title, description, dueDate, priority].some((v) => v !== undefined) || status === 'CANCELLED') {
      if (!manages && !setByMe) throw new ForbiddenError('Only the person who set this goal, a manager or HR can change it. You can update its progress');
      if (title !== undefined) goal.title = title;
      if (description !== undefined) goal.description = description || undefined;
      if (dueDate !== undefined) goal.dueDate = new Date(dueDate);
      if (priority !== undefined) goal.priority = priority;
    }
    if (status !== undefined || progress !== undefined) {
      const next = { progress: progress !== undefined ? Number(progress) : goal.progress, status: status ?? (progress !== undefined ? 'NOT_STARTED' : goal.status) };
      // Reopening a finished goal without a figure starts it again just short of done.
      if (status && status !== 'COMPLETED' && progress === undefined && next.progress >= 100) next.progress = 0;
      Object.assign(goal, settle(next));
    }
    await goal.save();
    res.json(await goal.populate(PERSON));
  },
);

/**
 * @swagger
 * /performance/goals/{id}:
 *   delete:
 *     tags: [Performance]
 *     summary: Delete a goal (whoever set it, a manager or HR)
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', validate([param('id').isMongoId()]), async (req: AuthRequest, res) => {
  const goal = await Goal.findOne({ $and: [{ _id: req.params.id, tenantId: req.user!.tenantId }, await scope(req)] });
  if (!goal) throw new NotFoundError('Goal not found');
  if (String(goal.createdById) !== req.user!.id && !(await mayManage(req, String(goal.employeeId)))) {
    throw new ForbiddenError('Only the person who set this goal, a manager or HR can delete it');
  }
  await goal.deleteOne();
  res.json({ message: 'Goal deleted' });
});

export default router;
