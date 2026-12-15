import { Router } from 'express';
import { body, query } from 'express-validator';
import { Types } from 'mongoose';
import { PerformanceReview, Employee, Notification } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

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
    { employeeId: req.user!.employeeId },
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

  // Allow access to employee, reviewer, or with permission
  const isEmployee = String(review.employeeId) === req.user!.employeeId;
  const isReviewer = String(review.reviewerId) === req.user!.employeeId;
  const hasPermission = req.user!.role.permissions.includes('performance:read');

  if (!isEmployee && !isReviewer && !hasPermission) {
    throw new BadRequestError('Not authorized to view this review');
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

    const employee = await Employee.findOne({ _id: employeeId, tenantId: req.user!.tenantId });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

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
    const reviewer = await Employee.findById(reviewerId).populate('user');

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
  const hasPermission = req.user!.role.permissions.includes('performance:manage');

  if (!isReviewer && !hasPermission) {
    throw new BadRequestError('Not authorized to update this review');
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
    if (String(review.reviewerId) !== req.user!.employeeId && !req.user!.role.permissions.includes('performance:manage')) {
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
  const isOwnProfile = req.params.employeeId === req.user!.employeeId;
  const hasPermission = req.user!.role.permissions.includes('performance:read');

  if (!isOwnProfile && !hasPermission) {
    throw new BadRequestError('Not authorized to view goals');
  }

  const reviews = await PerformanceReview.find({
    employeeId: req.params.employeeId,
    tenantId: req.user!.tenantId,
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
