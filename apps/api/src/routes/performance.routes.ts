import { Router } from 'express';
import { body, query } from 'express-validator';
import { Types } from 'mongoose';
import { PerformanceReview, Employee, Notification } from '@super-crm/database';
import { db, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, hasPermission, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError, ConflictError, ForbiddenError } from '../middleware/errorHandler';
import { assertInCompany, ownAndTeamIds, seesWholeCompany } from '../services/access-scope';
import goalRoutes from './goals.routes';
import feedbackRoutes from './feedback.routes';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);
router.use('/goals', goalRoutes);
router.use('/feedback', feedbackRoutes);

const EMPLOYEE_SUMMARY = {
  path: 'employee',
  select: 'firstName lastName employeeNumber avatar departmentId designationId',
  populate: [
    { path: 'department', select: 'name' },
    { path: 'designation', select: 'title' },
  ],
};

const REVIEWER_SUMMARY = { path: 'reviewer', select: 'firstName lastName' };

/**
 * Reviews hold ratings and private comments. HR sees the whole company's; everyone else sees their
 * own, the ones they are writing, and their team's.
 */
async function visibleReviews(req: AuthRequest): Promise<Record<string, any>> {
  if (seesWholeCompany(req, 'performance')) return {};
  const me = req.user!.employeeId;
  if (!me) return { _id: null };
  const ids = (await ownAndTeamIds(req)).map((id) => new Types.ObjectId(id));
  return { $or: [{ employeeId: { $in: ids } }, { reviewerId: new Types.ObjectId(me) }] };
}

/**
 * @swagger
 * /performance/overview:
 *   get:
 *     tags: [Performance]
 *     summary: Figures for the top of the performance screen, for the people the caller may see
 *     security:
 *       - bearerAuth: []
 */
router.get('/overview', async (req: AuthRequest, res) => {
  const tenantId = new Types.ObjectId(req.user!.tenantId);
  const scope = await visibleReviews(req);
  const goalScope = seesWholeCompany(req, 'performance')
    ? {}
    : { employeeId: { $in: (await ownAndTeamIds(req)).map((id) => new Types.ObjectId(id)) } };
  const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
  const [pendingReviews, activeGoals, completedGoals, rated] = await Promise.all([
    PerformanceReview.countDocuments({ tenantId, ...scope, status: { $in: ['PENDING', 'IN_PROGRESS'] } }),
    db.Goal.countDocuments({ tenantId, ...goalScope, status: { $in: ['NOT_STARTED', 'IN_PROGRESS'] } }),
    db.Goal.countDocuments({ tenantId, ...goalScope, status: 'COMPLETED' }),
    PerformanceReview.aggregate([
      { $match: { tenantId, ...scope, status: { $in: ['SUBMITTED', 'ACKNOWLEDGED', 'COMPLETED'] }, overallRating: { $gt: 0 }, submittedAt: { $gte: yearStart } } },
      { $group: { _id: '$employeeId', rating: { $avg: '$overallRating' }, reviews: { $sum: 1 } } },
      { $sort: { rating: -1, reviews: -1, _id: 1 } },
    ]),
  ]);
  const reviews = rated.reduce((n: number, r: any) => n + r.reviews, 0);
  const total = rated.reduce((n: number, r: any) => n + r.rating * r.reviews, 0);

  // A ranking of colleagues is for managers and HR, not for everyone.
  let topPerformers: unknown[] = [];
  if (hasPermission(req, 'performance:read')) {
    const top = rated.slice(0, 3);
    const people = await Employee.find({ _id: { $in: top.map((r: any) => r._id) }, tenantId, deletedAt: null })
      .select('firstName lastName designationId')
      .populate({ path: 'designation', select: 'title' });
    topPerformers = top.flatMap((r: any) => {
      const person: any = people.find((x) => String(x._id) === String(r._id));
      return person ? [{ id: String(r._id), firstName: person.firstName, lastName: person.lastName, title: person.designation?.title ?? null, rating: Math.round(r.rating * 10) / 10, reviews: r.reviews }] : [];
    });
  }

  res.json({
    pendingReviews,
    activeGoals,
    completedGoals,
    averageRating: reviews ? Math.round((total / reviews) * 10) / 10 : null,
    ratedReviews: reviews,
    topPerformers,
  });
});

/**
 * @swagger
 * /performance/reviews:
 *   get:
 *     tags: [Performance]
 *     summary: List performance reviews
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/reviews',
  requirePermissions('performance:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { employeeId, status, reviewType, period } = req.query;

    const where: Record<string, unknown> = {
      tenantId: req.user!.tenantId,
    };

    if (employeeId) where.employeeId = employeeId;
    if (status) where.status = status;
    if (reviewType) where.reviewType = reviewType;
    if (period) where.reviewPeriod = period;
    Object.assign(where, await visibleReviews(req));

    const result = await paginate(PerformanceReview, where, page, limit, {
      sort: { createdAt: -1 },
      populate: [EMPLOYEE_SUMMARY, REVIEWER_SUMMARY],
    });

    res.json(result);
  },
);

/**
 * @swagger
 * /performance/my-reviews:
 *   get:
 *     tags: [Performance]
 *     summary: Get my performance reviews
 *     security:
 *       - bearerAuth: []
 */
router.get('/my-reviews', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) {
    throw new BadRequestError('No employee profile linked');
  }

  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;

  const result = await paginate(
    PerformanceReview,
    { tenantId: req.user!.tenantId, employeeId: req.user!.employeeId },
    page,
    limit,
    { sort: { createdAt: -1 }, populate: REVIEWER_SUMMARY },
  );

  res.json(result);
});

/**
 * @swagger
 * /performance/pending-reviews:
 *   get:
 *     tags: [Performance]
 *     summary: Get reviews pending my action
 *     security:
 *       - bearerAuth: []
 */
router.get('/pending-reviews', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) {
    throw new BadRequestError('No employee profile linked');
  }

  const reviews = await PerformanceReview.find({
    tenantId: req.user!.tenantId,
    reviewerId: req.user!.employeeId,
    status: { $in: ['PENDING', 'IN_PROGRESS'] },
  })
    .populate(EMPLOYEE_SUMMARY)
    .sort({ dueDate: 1 });

  res.json(reviews);
});

/**
 * @swagger
 * /performance/reviews/{id}:
 *   get:
 *     tags: [Performance]
 *     summary: Get performance review by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/reviews/:id', async (req: AuthRequest, res) => {
  const review = await PerformanceReview.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
    ...(await visibleReviews(req)),
  })
    .populate({
      path: 'employee',
      select: 'firstName lastName email employeeNumber hireDate departmentId designationId managerId',
      populate: [
        { path: 'department', select: 'name' },
        { path: 'designation', select: 'title' },
        { path: 'manager', select: 'firstName lastName' },
      ],
    })
    .populate(REVIEWER_SUMMARY);

  if (!review) {
    throw new NotFoundError('Performance review not found');
  }

  res.json(review);
});

/**
 * @swagger
 * /performance/reviews:
 *   post:
 *     tags: [Performance]
 *     summary: Create performance review
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/reviews',
  requirePermissions('performance:manage'),
  validate([
    body('employeeId').notEmpty(),
    body('reviewerId').notEmpty(),
    body('reviewType').isIn(['ANNUAL', 'SEMI_ANNUAL', 'QUARTERLY', 'PROBATION', 'PROJECT', 'SPECIAL']),
    body('reviewPeriod').notEmpty(),
    body('dueDate').isISO8601(),
  ]),
  async (req: AuthRequest, res) => {
    const {
      employeeId,
      reviewerId,
      reviewType,
      reviewPeriod,
      dueDate,
      goals,
      competencies,
    } = req.body;

    const employee = await Employee.findOne({ _id: employeeId, tenantId: req.user!.tenantId, deletedAt: null });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }
    await assertInCompany(Employee, req.user!.tenantId, reviewerId, 'Reviewer', { deletedAt: null });

    const existing = await PerformanceReview.findOne({
      employeeId,
      reviewPeriod,
      reviewType,
      status: { $ne: 'CANCELLED' },
    });

    if (existing) {
      throw new BadRequestError('Review already exists for this period');
    }

    const review = await PerformanceReview.create({
      tenantId: req.user!.tenantId,
      employeeId,
      reviewerId,
      reviewType,
      reviewPeriod,
      dueDate: new Date(dueDate),
      goals: goals || [],
      competencies: competencies || [],
      status: 'PENDING',
    });

    // Notify reviewer
    const reviewer = await Employee.findOne({ _id: reviewerId, tenantId: req.user!.tenantId }).populate('user');

    if (reviewer?.user) {
      await Notification.create({
        tenantId: req.user!.tenantId,
        userId: reviewer.user._id,
        type: 'PERFORMANCE_REVIEW',
        title: 'New Performance Review Assigned',
        message: `You have been assigned to review ${employee.firstName} ${employee.lastName}`,
        data: {
          entityType: 'performance_review',
          entityId: review._id,
          channels: ['in_app', 'email'],
        },
      });
    }

    const created = await PerformanceReview.findById(review._id)
      .populate({ path: 'employee', select: 'firstName lastName' })
      .populate({ path: 'reviewer', select: 'firstName lastName' });

    res.status(201).json(created);
  },
);

/**
 * @swagger
 * /performance/reviews/{id}:
 *   put:
 *     tags: [Performance]
 *     summary: Update performance review
 *     security:
 *       - bearerAuth: []
 */
router.put('/reviews/:id', async (req: AuthRequest, res) => {
  const review = await PerformanceReview.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  });

  if (!review) {
    throw new NotFoundError('Performance review not found');
  }

  // Only reviewer or admin can update
  const isReviewer = String(review.reviewerId) === req.user!.employeeId;
  const canSee = hasPermission(req, 'performance:manage');

  if (!isReviewer && !canSee) {
    throw new BadRequestError('Not authorized to update this review');
  }

  // Once submitted, a review is what the employee saw and signed off; it no longer changes.
  if (!['PENDING', 'IN_PROGRESS'].includes(review.status)) {
    throw new ConflictError(`This review is ${review.status.toLowerCase()} and can no longer be edited`);
  }

  const {
    goals,
    competencies,
    achievements,
    areasOfImprovement,
    managerComments,
    overallRating,
    status,
  } = req.body;
  // Submitting, acknowledging and completing have their own steps.
  if (status !== undefined && !['PENDING', 'IN_PROGRESS', 'CANCELLED'].includes(status)) {
    throw new BadRequestError('Use submit, acknowledge or finalize to move a review on');
  }
  if (status === 'CANCELLED' && !canSee) throw new BadRequestError('Only HR can cancel a review');
  if (overallRating !== undefined && overallRating !== null && overallRating !== '' && !(Number(overallRating) >= 1 && Number(overallRating) <= 5)) {
    throw new BadRequestError('Rating must be between 1 and 5');
  }

  const updatedReview = await PerformanceReview.findByIdAndUpdate(
    req.params.id,
    {
      goals,
      competencies,
      achievements,
      areasOfImprovement,
      managerComments,
      overallRating: overallRating ? Number(overallRating) : undefined,
      status: status || (overallRating ? 'IN_PROGRESS' : undefined),
    },
    { new: true, runValidators: true },
  ).populate({ path: 'employee', select: 'firstName lastName' });

  res.json(updatedReview);
});

/**
 * @swagger
 * /performance/reviews/{id}/submit:
 *   post:
 *     tags: [Performance]
 *     summary: Submit performance review
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/reviews/:id/submit',
  validate([
    body('overallRating').isFloat({ min: 1, max: 5 }),
  ]),
  async (req: AuthRequest, res) => {
    const review = await PerformanceReview.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: { $in: ['PENDING', 'IN_PROGRESS'] },
    });

    if (!review) {
      throw new NotFoundError('Performance review not found or already submitted');
    }

    // Only reviewer can submit
    if (String(review.reviewerId) !== req.user!.employeeId && !hasPermission(req, 'performance:manage')) {
      throw new BadRequestError('Not authorized to submit this review');
    }

    const {
      overallRating,
      goals,
      competencies,
      achievements,
      areasOfImprovement,
      managerComments,
      recommendations,
    } = req.body;

    const updated = await PerformanceReview.findByIdAndUpdate(
      req.params.id,
      {
        overallRating: Number(overallRating),
        goals,
        competencies,
        achievements,
        areasOfImprovement,
        managerComments,
        recommendations,
        status: 'SUBMITTED',
        submittedAt: new Date(),
      },
      { new: true, runValidators: true },
    ).populate({ path: 'employee', select: 'firstName lastName', populate: { path: 'user', select: '_id' } });

    if (!updated) {
      throw new NotFoundError('Performance review not found');
    }

    const employeeUser = (updated.employee as any)?.user;
    if (employeeUser) {
      await Notification.create({
        tenantId: req.user!.tenantId,
        userId: employeeUser._id,
        type: 'PERFORMANCE_REVIEW',
        title: 'Performance Review Available',
        message: 'Your performance review has been submitted and is ready for your acknowledgment',
        data: {
          entityType: 'performance_review',
          entityId: review._id,
          channels: ['in_app', 'email'],
        },
      });
    }

    res.json(updated);
  },
);

/**
 * @swagger
 * /performance/reviews/{id}/acknowledge:
 *   post:
 *     tags: [Performance]
 *     summary: Acknowledge performance review (employee)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/reviews/:id/acknowledge',
  validate([body('employeeComments').optional()]),
  async (req: AuthRequest, res) => {
    const review = await PerformanceReview.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: 'SUBMITTED',
    });

    if (!review) {
      throw new NotFoundError('Performance review not found or not ready for acknowledgment');
    }

    // Only employee can acknowledge
    if (String(review.employeeId) !== req.user!.employeeId) {
      throw new BadRequestError('Not authorized to acknowledge this review');
    }

    const updated = await PerformanceReview.findByIdAndUpdate(
      req.params.id,
      {
        employeeComments: req.body.employeeComments,
        status: 'ACKNOWLEDGED',
        acknowledgedAt: new Date(),
      },
      { new: true },
    );

    res.json(updated);
  },
);

/**
 * @swagger
 * /performance/reviews/{id}/finalize:
 *   post:
 *     tags: [Performance]
 *     summary: Finalize performance review
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/reviews/:id/finalize',
  requirePermissions('performance:manage'),
  async (req: AuthRequest, res) => {
    const review = await PerformanceReview.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: 'ACKNOWLEDGED',
    });

    if (!review) {
      throw new NotFoundError('Performance review not found or not ready for finalization');
    }

    const updated = await PerformanceReview.findByIdAndUpdate(
      req.params.id,
      { status: 'COMPLETED', completedAt: new Date() },
      { new: true },
    );

    res.json(updated);
  },
);

/**
 * @swagger
 * /performance/stats:
 *   get:
 *     tags: [Performance]
 *     summary: Get performance statistics
 *     security:
 *       - bearerAuth: []
 */
router.get('/stats', requirePermissions('performance:read'), async (req: AuthRequest, res) => {
  const { period, departmentId } = req.query;

  const where: Record<string, any> = {
    tenantId: new Types.ObjectId(req.user!.tenantId),
    status: 'COMPLETED',
  };

  if (period) where.reviewPeriod = period;
  Object.assign(where, await visibleReviews(req));

  let reviews = await PerformanceReview.find(where)
    .select('overallRating employeeId')
    .populate({ path: 'employee', select: 'departmentId', populate: { path: 'department', select: 'id name' } });

  if (departmentId) {
    reviews = reviews.filter((r) => String((r.employee as any)?.departmentId) === String(departmentId));
  }

  // Calculate statistics
  const ratings = reviews.map((r) => Number(r.overallRating ?? 0));
  const avgRating = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : 0;

  const ratingDistribution = {
    excellent: ratings.filter((r) => r >= 4.5).length,
    good: ratings.filter((r) => r >= 3.5 && r < 4.5).length,
    satisfactory: ratings.filter((r) => r >= 2.5 && r < 3.5).length,
    needsImprovement: ratings.filter((r) => r >= 1.5 && r < 2.5).length,
    unsatisfactory: ratings.filter((r) => r < 1.5).length,
  };

  // Average rating per employee
  const byEmployee = await PerformanceReview.aggregate([
    { $match: where },
    { $group: { _id: '$employeeId', avgRating: { $avg: '$overallRating' } } },
  ]);

  res.json({
    totalReviews: reviews.length,
    averageRating: avgRating.toFixed(2),
    ratingDistribution,
    byEmployee,
  });
});

/**
 * @swagger
 * /performance/goals/{employeeId}:
 *   get:
 *     tags: [Performance]
 *     summary: Get employee goals
 *     security:
 *       - bearerAuth: []
 */
router.get('/goals/:employeeId', async (req: AuthRequest, res) => {
  const scope = await visibleReviews(req);
  // Someone reviewing this person may see the goals in that review; anyone else needs them on their team.
  if (Object.keys(scope).length && !(await ownAndTeamIds(req)).includes(req.params.employeeId)
    && !(req.user!.employeeId && (await PerformanceReview.exists({ tenantId: req.user!.tenantId, employeeId: req.params.employeeId, reviewerId: req.user!.employeeId })))) {
    throw new ForbiddenError('You can only see your own and your team\'s goals');
  }
  const reviews = await PerformanceReview.find({
    $and: [{ employeeId: req.params.employeeId, tenantId: req.user!.tenantId }, scope],
  })
    .select('reviewPeriod goals status')
    .sort({ createdAt: -1 });

  // Extract all goals from reviews
  const allGoals = reviews.flatMap((r) => {
    const goals = (r.goals ?? []) as Array<{
      title: string;
      description?: string;
      status?: string;
      weight?: number;
      rating?: number;
    }>;
    return goals.map((g) => ({
      ...g,
      reviewId: r._id,
      reviewPeriod: r.reviewPeriod,
      reviewStatus: r.status,
    }));
  });

  res.json(allGoals);
});

export default router;
