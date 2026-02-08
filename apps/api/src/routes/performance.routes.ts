import { Router } from 'express';
import { body, query } from 'express-validator';
import { prisma, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';
import { Decimal } from '@prisma/client/runtime/library';

const router = Router();

router.use(authenticate);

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

    const where: any = {
      tenantId: req.user!.tenantId,
    };

    if (employeeId) where.employeeId = employeeId;
    if (status) where.status = status;
    if (reviewType) where.reviewType = reviewType;
    if (period) where.reviewPeriod = period;

    const result = await paginate(
      prisma.performanceReview,
      {
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          employee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              employeeNumber: true,
              avatar: true,
              department: { select: { name: true } },
              designation: { select: { title: true } },
            },
          },
          reviewer: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
      },
      page,
      limit,
    );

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
    prisma.performanceReview,
    {
      where: { employeeId: req.user!.employeeId },
      orderBy: { createdAt: 'desc' },
      include: {
        reviewer: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    },
    page,
    limit,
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

  // Get reviews where user is reviewer
  const reviews = await prisma.performanceReview.findMany({
    where: {
      reviewerId: req.user!.employeeId,
      status: { in: ['PENDING', 'IN_PROGRESS'] },
    },
    include: {
      employee: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          employeeNumber: true,
          avatar: true,
          department: { select: { name: true } },
          designation: { select: { title: true } },
        },
      },
    },
    orderBy: { dueDate: 'asc' },
  });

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
  const review = await prisma.performanceReview.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
    },
    include: {
      employee: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          employeeNumber: true,
          hireDate: true,
          department: { select: { name: true } },
          designation: { select: { title: true } },
          manager: { select: { firstName: true, lastName: true } },
        },
      },
      reviewer: {
        select: { id: true, firstName: true, lastName: true },
      },
    },
  });

  if (!review) {
    throw new NotFoundError('Performance review not found');
  }

  // Allow access to employee, reviewer, or with permission
  const isEmployee = review.employeeId === req.user!.employeeId;
  const isReviewer = review.reviewerId === req.user!.employeeId;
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

    // Verify employee
    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, tenantId: req.user!.tenantId },
    });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    // Check for existing review
    const existing = await prisma.performanceReview.findFirst({
      where: {
        employeeId,
        reviewPeriod,
        reviewType,
        status: { not: 'CANCELLED' },
      },
    });

    if (existing) {
      throw new BadRequestError('Review already exists for this period');
    }

    const review = await prisma.performanceReview.create({
      data: {
        tenantId: req.user!.tenantId,
        employeeId,
        reviewerId,
        reviewType,
        reviewPeriod,
        dueDate: new Date(dueDate),
        goals: goals || [],
        competencies: competencies || [],
        status: 'PENDING',
      },
      include: {
        employee: {
          select: { firstName: true, lastName: true },
        },
        reviewer: {
          select: { firstName: true, lastName: true },
        },
      },
    });

    // Notify reviewer
    const reviewer = await prisma.employee.findUnique({
      where: { id: reviewerId },
      include: { user: true },
    });

    if (reviewer?.user) {
      await prisma.notification.create({
        data: {
          tenantId: req.user!.tenantId,
          userId: reviewer.user.id,
          type: 'PERFORMANCE_REVIEW',
          title: 'New Performance Review Assigned',
          message: `You have been assigned to review ${employee.firstName} ${employee.lastName}`,
          entityType: 'performance_review',
          entityId: review.id,
          channels: ['in_app', 'email'],
        },
      });
    }

    res.status(201).json(review);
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
  const review = await prisma.performanceReview.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
    },
  });

  if (!review) {
    throw new NotFoundError('Performance review not found');
  }

  // Only reviewer or admin can update
  const isReviewer = review.reviewerId === req.user!.employeeId;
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

  const updatedReview = await prisma.performanceReview.update({
    where: { id: req.params.id },
    data: {
      goals,
      competencies,
      achievements,
      areasOfImprovement,
      managerComments,
      overallRating: overallRating ? new Decimal(overallRating) : undefined,
      status: status || (overallRating ? 'IN_PROGRESS' : undefined),
      updatedAt: new Date(),
    },
    include: {
      employee: {
        select: { firstName: true, lastName: true },
      },
    },
  });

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
    const review = await prisma.performanceReview.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
        status: { in: ['PENDING', 'IN_PROGRESS'] },
      },
    });

    if (!review) {
      throw new NotFoundError('Performance review not found or already submitted');
    }

    // Only reviewer can submit
    if (review.reviewerId !== req.user!.employeeId && !req.user!.role.permissions.includes('performance:manage')) {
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

    const updated = await prisma.performanceReview.update({
      where: { id: req.params.id },
      data: {
        overallRating: new Decimal(overallRating),
        goals,
        competencies,
        achievements,
        areasOfImprovement,
        managerComments,
        recommendations,
        status: 'SUBMITTED',
        submittedAt: new Date(),
      },
      include: {
        employee: { select: { firstName: true, lastName: true, user: true } },
      },
    });

    // Notify employee
    if (updated.employee.user) {
      await prisma.notification.create({
        data: {
          tenantId: req.user!.tenantId,
          userId: updated.employee.user.id,
          type: 'PERFORMANCE_REVIEW',
          title: 'Performance Review Available',
          message: 'Your performance review has been submitted and is ready for your acknowledgment',
          entityType: 'performance_review',
          entityId: review.id,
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
    const review = await prisma.performanceReview.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
        status: 'SUBMITTED',
      },
    });

    if (!review) {
      throw new NotFoundError('Performance review not found or not ready for acknowledgment');
    }

    // Only employee can acknowledge
    if (review.employeeId !== req.user!.employeeId) {
      throw new BadRequestError('Not authorized to acknowledge this review');
    }

    const updated = await prisma.performanceReview.update({
      where: { id: req.params.id },
      data: {
        employeeComments: req.body.employeeComments,
        status: 'ACKNOWLEDGED',
        acknowledgedAt: new Date(),
      },
    });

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
    const review = await prisma.performanceReview.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
        status: 'ACKNOWLEDGED',
      },
    });

    if (!review) {
      throw new NotFoundError('Performance review not found or not ready for finalization');
    }

    const updated = await prisma.performanceReview.update({
      where: { id: req.params.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
      },
    });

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

  const where: any = {
    tenantId: req.user!.tenantId,
    status: 'COMPLETED',
  };

  if (period) where.reviewPeriod = period;
  if (departmentId) {
    where.employee = { departmentId };
  }

  const reviews = await prisma.performanceReview.findMany({
    where,
    select: {
      overallRating: true,
      employee: {
        select: {
          department: { select: { id: true, name: true } },
        },
      },
    },
  });

  // Calculate statistics
  const ratings = reviews.map((r) => Number(r.overallRating));
  const avgRating = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : 0;

  const ratingDistribution = {
    excellent: ratings.filter((r) => r >= 4.5).length,
    good: ratings.filter((r) => r >= 3.5 && r < 4.5).length,
    satisfactory: ratings.filter((r) => r >= 2.5 && r < 3.5).length,
    needsImprovement: ratings.filter((r) => r >= 1.5 && r < 2.5).length,
    unsatisfactory: ratings.filter((r) => r < 1.5).length,
  };

  // By department
  const byDepartment = await prisma.performanceReview.groupBy({
    by: ['employeeId'],
    where,
    _avg: { overallRating: true },
  });

  res.json({
    totalReviews: reviews.length,
    averageRating: avgRating.toFixed(2),
    ratingDistribution,
    byDepartment,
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

  const reviews = await prisma.performanceReview.findMany({
    where: {
      employeeId: req.params.employeeId,
      tenantId: req.user!.tenantId,
    },
    select: {
      id: true,
      reviewPeriod: true,
      goals: true,
      status: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  // Extract all goals from reviews
  const allGoals = reviews.flatMap((r) => {
    const goals = r.goals as Array<{
      title: string;
      description?: string;
      status?: string;
      weight?: number;
      rating?: number;
    }>;
    return goals.map((g) => ({
      ...g,
      reviewId: r.id,
      reviewPeriod: r.reviewPeriod,
      reviewStatus: r.status,
    }));
  });

  res.json(allGoals);
});

export default router;
