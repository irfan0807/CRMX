"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const database_1 = require("../config/database");
const validate_1 = require("../middleware/validate");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const library_1 = require("@prisma/client/runtime/library");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
/**
 * @swagger
 * /performance/reviews:
 *   get:
 *     tags: [Performance]
 *     summary: List performance reviews
 *     security:
 *       - bearerAuth: []
 */
router.get('/reviews', (0, auth_1.requirePermissions)('performance:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const { employeeId, status, reviewType, period } = req.query;
    const where = {
        tenantId: req.user.tenantId,
    };
    if (employeeId)
        where.employeeId = employeeId;
    if (status)
        where.status = status;
    if (reviewType)
        where.reviewType = reviewType;
    if (period)
        where.reviewPeriod = period;
    const result = await (0, database_1.paginate)(database_1.prisma.performanceReview, {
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
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /performance/my-reviews:
 *   get:
 *     tags: [Performance]
 *     summary: Get my performance reviews
 *     security:
 *       - bearerAuth: []
 */
router.get('/my-reviews', async (req, res) => {
    if (!req.user.employeeId) {
        throw new errorHandler_1.BadRequestError('No employee profile linked');
    }
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const result = await (0, database_1.paginate)(database_1.prisma.performanceReview, {
        where: { employeeId: req.user.employeeId },
        orderBy: { createdAt: 'desc' },
        include: {
            reviewer: {
                select: { id: true, firstName: true, lastName: true },
            },
        },
    }, page, limit);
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
router.get('/pending-reviews', async (req, res) => {
    if (!req.user.employeeId) {
        throw new errorHandler_1.BadRequestError('No employee profile linked');
    }
    // Get reviews where user is reviewer
    const reviews = await database_1.prisma.performanceReview.findMany({
        where: {
            reviewerId: req.user.employeeId,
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
router.get('/reviews/:id', async (req, res) => {
    const review = await database_1.prisma.performanceReview.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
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
        throw new errorHandler_1.NotFoundError('Performance review not found');
    }
    // Allow access to employee, reviewer, or with permission
    const isEmployee = review.employeeId === req.user.employeeId;
    const isReviewer = review.reviewerId === req.user.employeeId;
    const hasPermission = req.user.role.permissions.includes('performance:read');
    if (!isEmployee && !isReviewer && !hasPermission) {
        throw new errorHandler_1.BadRequestError('Not authorized to view this review');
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
router.post('/reviews', (0, auth_1.requirePermissions)('performance:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('employeeId').notEmpty(),
    (0, express_validator_1.body)('reviewerId').notEmpty(),
    (0, express_validator_1.body)('reviewType').isIn(['ANNUAL', 'SEMI_ANNUAL', 'QUARTERLY', 'PROBATION', 'PROJECT', 'SPECIAL']),
    (0, express_validator_1.body)('reviewPeriod').notEmpty(),
    (0, express_validator_1.body)('dueDate').isISO8601(),
]), async (req, res) => {
    const { employeeId, reviewerId, reviewType, reviewPeriod, dueDate, goals, competencies, } = req.body;
    // Verify employee
    const employee = await database_1.prisma.employee.findFirst({
        where: { id: employeeId, tenantId: req.user.tenantId },
    });
    if (!employee) {
        throw new errorHandler_1.NotFoundError('Employee not found');
    }
    // Check for existing review
    const existing = await database_1.prisma.performanceReview.findFirst({
        where: {
            employeeId,
            reviewPeriod,
            reviewType,
            status: { not: 'CANCELLED' },
        },
    });
    if (existing) {
        throw new errorHandler_1.BadRequestError('Review already exists for this period');
    }
    const review = await database_1.prisma.performanceReview.create({
        data: {
            tenantId: req.user.tenantId,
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
    const reviewer = await database_1.prisma.employee.findUnique({
        where: { id: reviewerId },
        include: { user: true },
    });
    if (reviewer?.user) {
        await database_1.prisma.notification.create({
            data: {
                tenantId: req.user.tenantId,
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
});
/**
 * @swagger
 * /performance/reviews/{id}:
 *   put:
 *     tags: [Performance]
 *     summary: Update performance review
 *     security:
 *       - bearerAuth: []
 */
router.put('/reviews/:id', async (req, res) => {
    const review = await database_1.prisma.performanceReview.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
    });
    if (!review) {
        throw new errorHandler_1.NotFoundError('Performance review not found');
    }
    // Only reviewer or admin can update
    const isReviewer = review.reviewerId === req.user.employeeId;
    const hasPermission = req.user.role.permissions.includes('performance:manage');
    if (!isReviewer && !hasPermission) {
        throw new errorHandler_1.BadRequestError('Not authorized to update this review');
    }
    const { goals, competencies, achievements, areasOfImprovement, managerComments, overallRating, status, } = req.body;
    const updatedReview = await database_1.prisma.performanceReview.update({
        where: { id: req.params.id },
        data: {
            goals,
            competencies,
            achievements,
            areasOfImprovement,
            managerComments,
            overallRating: overallRating ? new library_1.Decimal(overallRating) : undefined,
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
router.post('/reviews/:id/submit', (0, validate_1.validate)([
    (0, express_validator_1.body)('overallRating').isFloat({ min: 1, max: 5 }),
]), async (req, res) => {
    const review = await database_1.prisma.performanceReview.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: { in: ['PENDING', 'IN_PROGRESS'] },
        },
    });
    if (!review) {
        throw new errorHandler_1.NotFoundError('Performance review not found or already submitted');
    }
    // Only reviewer can submit
    if (review.reviewerId !== req.user.employeeId && !req.user.role.permissions.includes('performance:manage')) {
        throw new errorHandler_1.BadRequestError('Not authorized to submit this review');
    }
    const { overallRating, goals, competencies, achievements, areasOfImprovement, managerComments, recommendations, } = req.body;
    const updated = await database_1.prisma.performanceReview.update({
        where: { id: req.params.id },
        data: {
            overallRating: new library_1.Decimal(overallRating),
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
        await database_1.prisma.notification.create({
            data: {
                tenantId: req.user.tenantId,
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
});
/**
 * @swagger
 * /performance/reviews/{id}/acknowledge:
 *   post:
 *     tags: [Performance]
 *     summary: Acknowledge performance review (employee)
 *     security:
 *       - bearerAuth: []
 */
router.post('/reviews/:id/acknowledge', (0, validate_1.validate)([(0, express_validator_1.body)('employeeComments').optional()]), async (req, res) => {
    const review = await database_1.prisma.performanceReview.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: 'SUBMITTED',
        },
    });
    if (!review) {
        throw new errorHandler_1.NotFoundError('Performance review not found or not ready for acknowledgment');
    }
    // Only employee can acknowledge
    if (review.employeeId !== req.user.employeeId) {
        throw new errorHandler_1.BadRequestError('Not authorized to acknowledge this review');
    }
    const updated = await database_1.prisma.performanceReview.update({
        where: { id: req.params.id },
        data: {
            employeeComments: req.body.employeeComments,
            status: 'ACKNOWLEDGED',
            acknowledgedAt: new Date(),
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /performance/reviews/{id}/finalize:
 *   post:
 *     tags: [Performance]
 *     summary: Finalize performance review
 *     security:
 *       - bearerAuth: []
 */
router.post('/reviews/:id/finalize', (0, auth_1.requirePermissions)('performance:manage'), async (req, res) => {
    const review = await database_1.prisma.performanceReview.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: 'ACKNOWLEDGED',
        },
    });
    if (!review) {
        throw new errorHandler_1.NotFoundError('Performance review not found or not ready for finalization');
    }
    const updated = await database_1.prisma.performanceReview.update({
        where: { id: req.params.id },
        data: {
            status: 'COMPLETED',
            completedAt: new Date(),
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /performance/stats:
 *   get:
 *     tags: [Performance]
 *     summary: Get performance statistics
 *     security:
 *       - bearerAuth: []
 */
router.get('/stats', (0, auth_1.requirePermissions)('performance:read'), async (req, res) => {
    const { period, departmentId } = req.query;
    const where = {
        tenantId: req.user.tenantId,
        status: 'COMPLETED',
    };
    if (period)
        where.reviewPeriod = period;
    if (departmentId) {
        where.employee = { departmentId };
    }
    const reviews = await database_1.prisma.performanceReview.findMany({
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
    const byDepartment = await database_1.prisma.performanceReview.groupBy({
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
router.get('/goals/:employeeId', async (req, res) => {
    const isOwnProfile = req.params.employeeId === req.user.employeeId;
    const hasPermission = req.user.role.permissions.includes('performance:read');
    if (!isOwnProfile && !hasPermission) {
        throw new errorHandler_1.BadRequestError('Not authorized to view goals');
    }
    const reviews = await database_1.prisma.performanceReview.findMany({
        where: {
            employeeId: req.params.employeeId,
            tenantId: req.user.tenantId,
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
        const goals = r.goals;
        return goals.map((g) => ({
            ...g,
            reviewId: r.id,
            reviewPeriod: r.reviewPeriod,
            reviewStatus: r.status,
        }));
    });
    res.json(allGoals);
});
exports.default = router;
//# sourceMappingURL=performance.routes.js.map