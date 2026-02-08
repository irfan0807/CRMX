"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const dayjs_1 = __importDefault(require("dayjs"));
const database_1 = require("../config/database");
const validate_1 = require("../middleware/validate");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
// ============ Leave Types ============
/**
 * @swagger
 * /leaves/types:
 *   get:
 *     tags: [Leaves]
 *     summary: List leave types
 *     security:
 *       - bearerAuth: []
 */
router.get('/types', async (req, res) => {
    const leaveTypes = await database_1.prisma.leaveType.findMany({
        where: {
            tenantId: req.user.tenantId,
            isActive: true,
        },
        orderBy: { name: 'asc' },
    });
    res.json(leaveTypes);
});
/**
 * @swagger
 * /leaves/types:
 *   post:
 *     tags: [Leaves]
 *     summary: Create leave type
 *     security:
 *       - bearerAuth: []
 */
router.post('/types', (0, auth_1.requirePermissions)('leaves:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('name').notEmpty().trim(),
    (0, express_validator_1.body)('code').notEmpty().trim(),
    (0, express_validator_1.body)('defaultDays').isFloat({ min: 0 }),
]), async (req, res) => {
    const { name, code, description, defaultDays, maxDays, isPaid, requiresApproval, requiresDocument, minDaysNotice, maxConsecutive, allowCarryForward, maxCarryForward, allowEncashment, encashmentRate, applicableGender, color, } = req.body;
    const existing = await database_1.prisma.leaveType.findFirst({
        where: { code, tenantId: req.user.tenantId },
    });
    if (existing) {
        throw new errorHandler_1.BadRequestError('Leave type code already exists');
    }
    const leaveType = await database_1.prisma.leaveType.create({
        data: {
            tenantId: req.user.tenantId,
            name,
            code,
            description,
            defaultDays,
            maxDays,
            isPaid: isPaid ?? true,
            requiresApproval: requiresApproval ?? true,
            requiresDocument: requiresDocument ?? false,
            minDaysNotice: minDaysNotice ?? 0,
            maxConsecutive,
            allowCarryForward: allowCarryForward ?? false,
            maxCarryForward,
            allowEncashment: allowEncashment ?? false,
            encashmentRate,
            applicableGender,
            color: color || '#3B82F6',
            isActive: true,
        },
    });
    res.status(201).json(leaveType);
});
// ============ Leave Requests ============
/**
 * @swagger
 * /leaves:
 *   get:
 *     tags: [Leaves]
 *     summary: List leave requests
 *     security:
 *       - bearerAuth: []
 */
router.get('/', (0, auth_1.requirePermissions)('leaves:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
    (0, express_validator_1.query)('employeeId').optional(),
    (0, express_validator_1.query)('status').optional(),
    (0, express_validator_1.query)('leaveTypeId').optional(),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const { employeeId, status, leaveTypeId, startDate, endDate } = req.query;
    const where = {
        tenantId: req.user.tenantId,
    };
    if (employeeId)
        where.employeeId = employeeId;
    if (status)
        where.status = status;
    if (leaveTypeId)
        where.leaveTypeId = leaveTypeId;
    if (startDate || endDate) {
        where.OR = [
            {
                startDate: {
                    ...(startDate && { gte: new Date(startDate) }),
                    ...(endDate && { lte: new Date(endDate) }),
                },
            },
            {
                endDate: {
                    ...(startDate && { gte: new Date(startDate) }),
                    ...(endDate && { lte: new Date(endDate) }),
                },
            },
        ];
    }
    const result = await (0, database_1.paginate)(database_1.prisma.leaveRequest, {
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
                },
            },
            leaveType: { select: { id: true, name: true, color: true, isPaid: true } },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /leaves/my:
 *   get:
 *     tags: [Leaves]
 *     summary: Get my leave requests
 *     security:
 *       - bearerAuth: []
 */
router.get('/my', async (req, res) => {
    if (!req.user.employeeId) {
        throw new errorHandler_1.BadRequestError('No employee profile linked');
    }
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const result = await (0, database_1.paginate)(database_1.prisma.leaveRequest, {
        where: { employeeId: req.user.employeeId },
        orderBy: { createdAt: 'desc' },
        include: {
            leaveType: { select: { id: true, name: true, color: true, isPaid: true } },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /leaves/my/balances:
 *   get:
 *     tags: [Leaves]
 *     summary: Get my leave balances
 *     security:
 *       - bearerAuth: []
 */
router.get('/my/balances', async (req, res) => {
    if (!req.user.employeeId) {
        throw new errorHandler_1.BadRequestError('No employee profile linked');
    }
    const year = parseInt(req.query.year) || new Date().getFullYear();
    const balances = await database_1.prisma.leaveBalance.findMany({
        where: {
            employeeId: req.user.employeeId,
            year,
        },
        include: {
            leaveType: true,
        },
    });
    res.json(balances);
});
/**
 * @swagger
 * /leaves/{id}:
 *   get:
 *     tags: [Leaves]
 *     summary: Get leave request by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', async (req, res) => {
    const leave = await database_1.prisma.leaveRequest.findFirst({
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
                    department: { select: { name: true } },
                    manager: { select: { id: true, firstName: true, lastName: true } },
                },
            },
            leaveType: true,
        },
    });
    if (!leave) {
        throw new errorHandler_1.NotFoundError('Leave request not found');
    }
    res.json(leave);
});
/**
 * @swagger
 * /leaves:
 *   post:
 *     tags: [Leaves]
 *     summary: Create leave request
 *     security:
 *       - bearerAuth: []
 */
router.post('/', (0, validate_1.validate)([
    (0, express_validator_1.body)('leaveTypeId').notEmpty(),
    (0, express_validator_1.body)('startDate').isISO8601(),
    (0, express_validator_1.body)('endDate').isISO8601(),
    (0, express_validator_1.body)('reason').optional(),
    (0, express_validator_1.body)('isHalfDay').optional().isBoolean(),
    (0, express_validator_1.body)('halfDayType').optional().isIn(['FIRST_HALF', 'SECOND_HALF']),
]), async (req, res) => {
    const employeeId = req.body.employeeId || req.user.employeeId;
    if (!employeeId) {
        throw new errorHandler_1.BadRequestError('Employee ID is required');
    }
    const { leaveTypeId, startDate, endDate, reason, isHalfDay, halfDayType, documents } = req.body;
    // Verify leave type
    const leaveType = await database_1.prisma.leaveType.findFirst({
        where: { id: leaveTypeId, tenantId: req.user.tenantId, isActive: true },
    });
    if (!leaveType) {
        throw new errorHandler_1.BadRequestError('Invalid leave type');
    }
    // Calculate total days
    const start = (0, dayjs_1.default)(startDate);
    const end = (0, dayjs_1.default)(endDate);
    if (end.isBefore(start)) {
        throw new errorHandler_1.BadRequestError('End date must be after start date');
    }
    let totalDays = end.diff(start, 'day') + 1;
    if (isHalfDay)
        totalDays = 0.5;
    // Check minimum notice
    const noticeDays = start.diff((0, dayjs_1.default)(), 'day');
    if (noticeDays < leaveType.minDaysNotice) {
        throw new errorHandler_1.BadRequestError(`Minimum ${leaveType.minDaysNotice} days notice required`);
    }
    // Check max consecutive days
    if (leaveType.maxConsecutive && totalDays > leaveType.maxConsecutive) {
        throw new errorHandler_1.BadRequestError(`Maximum ${leaveType.maxConsecutive} consecutive days allowed`);
    }
    // Check balance
    const year = start.year();
    const balance = await database_1.prisma.leaveBalance.findFirst({
        where: { employeeId, leaveTypeId, year },
    });
    const available = balance
        ? Number(balance.allocated) + Number(balance.carryForward) - Number(balance.used) - Number(balance.pending)
        : Number(leaveType.defaultDays);
    if (totalDays > available) {
        throw new errorHandler_1.BadRequestError(`Insufficient leave balance. Available: ${available} days`);
    }
    // Check overlapping leaves
    const overlapping = await database_1.prisma.leaveRequest.findFirst({
        where: {
            employeeId,
            status: { in: ['PENDING', 'APPROVED'] },
            OR: [
                {
                    startDate: { lte: new Date(endDate) },
                    endDate: { gte: new Date(startDate) },
                },
            ],
        },
    });
    if (overlapping) {
        throw new errorHandler_1.BadRequestError('Leave dates overlap with existing request');
    }
    const leave = await database_1.prisma.leaveRequest.create({
        data: {
            tenantId: req.user.tenantId,
            employeeId,
            leaveTypeId,
            startDate: new Date(startDate),
            endDate: new Date(endDate),
            isHalfDay: isHalfDay || false,
            halfDayType,
            totalDays,
            reason,
            status: leaveType.requiresApproval ? 'PENDING' : 'APPROVED',
            documents: documents || [],
        },
        include: {
            leaveType: true,
            employee: { select: { firstName: true, lastName: true } },
        },
    });
    // Update pending balance
    if (balance) {
        await database_1.prisma.leaveBalance.update({
            where: { id: balance.id },
            data: { pending: { increment: totalDays } },
        });
    }
    // Create notification for manager
    const employee = await database_1.prisma.employee.findUnique({
        where: { id: employeeId },
        include: { manager: { include: { user: true } } },
    });
    if (employee?.manager?.user) {
        await database_1.prisma.notification.create({
            data: {
                tenantId: req.user.tenantId,
                userId: employee.manager.user.id,
                type: 'LEAVE_REQUEST',
                title: 'New Leave Request',
                message: `${employee.firstName} ${employee.lastName} has requested ${totalDays} days of ${leaveType.name}`,
                entityType: 'leave_request',
                entityId: leave.id,
                channels: ['in_app', 'email'],
            },
        });
    }
    res.status(201).json(leave);
});
/**
 * @swagger
 * /leaves/{id}/approve:
 *   post:
 *     tags: [Leaves]
 *     summary: Approve leave request
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/approve', (0, auth_1.requirePermissions)('leaves:approve'), (0, validate_1.validate)([(0, express_validator_1.body)('comment').optional()]), async (req, res) => {
    const leave = await database_1.prisma.leaveRequest.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: 'PENDING',
        },
    });
    if (!leave) {
        throw new errorHandler_1.NotFoundError('Leave request not found or already processed');
    }
    const updated = await database_1.prisma.leaveRequest.update({
        where: { id: req.params.id },
        data: {
            status: 'APPROVED',
            approverId: req.user.id,
            approverComment: req.body.comment,
            approvedAt: new Date(),
        },
        include: { employee: true, leaveType: true },
    });
    // Update leave balance
    const year = (0, dayjs_1.default)(leave.startDate).year();
    await database_1.prisma.leaveBalance.updateMany({
        where: {
            employeeId: leave.employeeId,
            leaveTypeId: leave.leaveTypeId,
            year,
        },
        data: {
            used: { increment: Number(leave.totalDays) },
            pending: { decrement: Number(leave.totalDays) },
        },
    });
    // Notify employee
    const employee = await database_1.prisma.employee.findUnique({
        where: { id: leave.employeeId },
        include: { user: true },
    });
    if (employee?.user) {
        await database_1.prisma.notification.create({
            data: {
                tenantId: req.user.tenantId,
                userId: employee.user.id,
                type: 'LEAVE_APPROVED',
                title: 'Leave Request Approved',
                message: `Your ${updated.leaveType.name} request has been approved`,
                entityType: 'leave_request',
                entityId: leave.id,
                channels: ['in_app', 'email'],
            },
        });
    }
    res.json(updated);
});
/**
 * @swagger
 * /leaves/{id}/reject:
 *   post:
 *     tags: [Leaves]
 *     summary: Reject leave request
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/reject', (0, auth_1.requirePermissions)('leaves:approve'), (0, validate_1.validate)([(0, express_validator_1.body)('comment').notEmpty()]), async (req, res) => {
    const leave = await database_1.prisma.leaveRequest.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: 'PENDING',
        },
    });
    if (!leave) {
        throw new errorHandler_1.NotFoundError('Leave request not found or already processed');
    }
    const updated = await database_1.prisma.leaveRequest.update({
        where: { id: req.params.id },
        data: {
            status: 'REJECTED',
            approverId: req.user.id,
            approverComment: req.body.comment,
            approvedAt: new Date(),
        },
        include: { leaveType: true },
    });
    // Restore pending balance
    const year = (0, dayjs_1.default)(leave.startDate).year();
    await database_1.prisma.leaveBalance.updateMany({
        where: {
            employeeId: leave.employeeId,
            leaveTypeId: leave.leaveTypeId,
            year,
        },
        data: {
            pending: { decrement: Number(leave.totalDays) },
        },
    });
    // Notify employee
    const employee = await database_1.prisma.employee.findUnique({
        where: { id: leave.employeeId },
        include: { user: true },
    });
    if (employee?.user) {
        await database_1.prisma.notification.create({
            data: {
                tenantId: req.user.tenantId,
                userId: employee.user.id,
                type: 'LEAVE_REJECTED',
                title: 'Leave Request Rejected',
                message: `Your ${updated.leaveType.name} request has been rejected: ${req.body.comment}`,
                entityType: 'leave_request',
                entityId: leave.id,
                channels: ['in_app', 'email'],
            },
        });
    }
    res.json(updated);
});
/**
 * @swagger
 * /leaves/{id}/cancel:
 *   post:
 *     tags: [Leaves]
 *     summary: Cancel leave request
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/cancel', (0, validate_1.validate)([(0, express_validator_1.body)('reason').notEmpty()]), async (req, res) => {
    const leave = await database_1.prisma.leaveRequest.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: { in: ['PENDING', 'APPROVED'] },
        },
    });
    if (!leave) {
        throw new errorHandler_1.NotFoundError('Leave request not found or cannot be cancelled');
    }
    // Only allow employee or admin to cancel
    if (leave.employeeId !== req.user.employeeId && !req.user.role.permissions.includes('leaves:manage')) {
        throw new errorHandler_1.BadRequestError('Not authorized to cancel this leave');
    }
    const updated = await database_1.prisma.leaveRequest.update({
        where: { id: req.params.id },
        data: {
            status: 'CANCELLED',
            cancelReason: req.body.reason,
            cancelledAt: new Date(),
        },
    });
    // Restore balance
    const year = (0, dayjs_1.default)(leave.startDate).year();
    if (leave.status === 'APPROVED') {
        await database_1.prisma.leaveBalance.updateMany({
            where: {
                employeeId: leave.employeeId,
                leaveTypeId: leave.leaveTypeId,
                year,
            },
            data: {
                used: { decrement: Number(leave.totalDays) },
            },
        });
    }
    else {
        await database_1.prisma.leaveBalance.updateMany({
            where: {
                employeeId: leave.employeeId,
                leaveTypeId: leave.leaveTypeId,
                year,
            },
            data: {
                pending: { decrement: Number(leave.totalDays) },
            },
        });
    }
    res.json(updated);
});
/**
 * @swagger
 * /leaves/calendar:
 *   get:
 *     tags: [Leaves]
 *     summary: Get leave calendar
 *     security:
 *       - bearerAuth: []
 */
router.get('/calendar/view', (0, auth_1.requirePermissions)('leaves:read'), async (req, res) => {
    const startDate = req.query.startDate || (0, dayjs_1.default)().startOf('month').format('YYYY-MM-DD');
    const endDate = req.query.endDate || (0, dayjs_1.default)().endOf('month').format('YYYY-MM-DD');
    const departmentId = req.query.departmentId;
    const where = {
        tenantId: req.user.tenantId,
        status: { in: ['APPROVED', 'PENDING'] },
        OR: [
            {
                startDate: { gte: new Date(startDate), lte: new Date(endDate) },
            },
            {
                endDate: { gte: new Date(startDate), lte: new Date(endDate) },
            },
            {
                startDate: { lte: new Date(startDate) },
                endDate: { gte: new Date(endDate) },
            },
        ],
    };
    if (departmentId) {
        where.employee = { departmentId };
    }
    const leaves = await database_1.prisma.leaveRequest.findMany({
        where,
        include: {
            employee: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    avatar: true,
                    department: { select: { name: true } },
                },
            },
            leaveType: { select: { name: true, color: true } },
        },
        orderBy: { startDate: 'asc' },
    });
    res.json(leaves);
});
exports.default = router;
//# sourceMappingURL=leaves.routes.js.map