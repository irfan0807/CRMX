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
/**
 * @swagger
 * /attendance:
 *   get:
 *     tags: [Attendance]
 *     summary: List attendance records
 *     security:
 *       - bearerAuth: []
 */
router.get('/', (0, auth_1.requirePermissions)('attendance:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
    (0, express_validator_1.query)('employeeId').optional(),
    (0, express_validator_1.query)('startDate').optional().isISO8601(),
    (0, express_validator_1.query)('endDate').optional().isISO8601(),
    (0, express_validator_1.query)('status').optional(),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const { employeeId, startDate, endDate, status } = req.query;
    const where = {
        tenantId: req.user.tenantId,
    };
    if (employeeId)
        where.employeeId = employeeId;
    if (status)
        where.status = status;
    if (startDate || endDate) {
        where.date = {};
        if (startDate)
            where.date.gte = new Date(startDate);
        if (endDate)
            where.date.lte = new Date(endDate);
    }
    const result = await (0, database_1.paginate)(database_1.prisma.attendanceRecord, {
        where,
        orderBy: { date: 'desc' },
        include: {
            employee: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    employeeNumber: true,
                    department: { select: { name: true } },
                },
            },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /attendance/my:
 *   get:
 *     tags: [Attendance]
 *     summary: Get my attendance records
 *     security:
 *       - bearerAuth: []
 */
router.get('/my', async (req, res) => {
    if (!req.user.employeeId) {
        throw new errorHandler_1.BadRequestError('No employee profile linked');
    }
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const startDate = req.query.startDate || (0, dayjs_1.default)().startOf('month').format('YYYY-MM-DD');
    const endDate = req.query.endDate || (0, dayjs_1.default)().endOf('month').format('YYYY-MM-DD');
    const result = await (0, database_1.paginate)(database_1.prisma.attendanceRecord, {
        where: {
            employeeId: req.user.employeeId,
            date: {
                gte: new Date(startDate),
                lte: new Date(endDate),
            },
        },
        orderBy: { date: 'desc' },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /attendance/clock-in:
 *   post:
 *     tags: [Attendance]
 *     summary: Clock in
 *     security:
 *       - bearerAuth: []
 */
router.post('/clock-in', (0, validate_1.validate)([
    (0, express_validator_1.body)('location').optional(),
    (0, express_validator_1.body)('notes').optional(),
]), async (req, res) => {
    if (!req.user.employeeId) {
        throw new errorHandler_1.BadRequestError('No employee profile linked');
    }
    const today = (0, dayjs_1.default)().format('YYYY-MM-DD');
    // Check existing record
    const existing = await database_1.prisma.attendanceRecord.findFirst({
        where: {
            employeeId: req.user.employeeId,
            date: new Date(today),
        },
    });
    if (existing && existing.clockIn) {
        throw new errorHandler_1.BadRequestError('Already clocked in today');
    }
    const now = new Date();
    const record = existing
        ? await database_1.prisma.attendanceRecord.update({
            where: { id: existing.id },
            data: {
                clockIn: now,
                clockInLocation: req.body.location,
                source: 'WEB_PORTAL',
            },
        })
        : await database_1.prisma.attendanceRecord.create({
            data: {
                tenantId: req.user.tenantId,
                employeeId: req.user.employeeId,
                date: new Date(today),
                clockIn: now,
                clockInLocation: req.body.location,
                status: 'PRESENT',
                source: 'WEB_PORTAL',
                notes: req.body.notes,
            },
        });
    res.json(record);
});
/**
 * @swagger
 * /attendance/clock-out:
 *   post:
 *     tags: [Attendance]
 *     summary: Clock out
 *     security:
 *       - bearerAuth: []
 */
router.post('/clock-out', (0, validate_1.validate)([
    (0, express_validator_1.body)('location').optional(),
    (0, express_validator_1.body)('notes').optional(),
]), async (req, res) => {
    if (!req.user.employeeId) {
        throw new errorHandler_1.BadRequestError('No employee profile linked');
    }
    const today = (0, dayjs_1.default)().format('YYYY-MM-DD');
    const record = await database_1.prisma.attendanceRecord.findFirst({
        where: {
            employeeId: req.user.employeeId,
            date: new Date(today),
        },
    });
    if (!record || !record.clockIn) {
        throw new errorHandler_1.BadRequestError('No clock-in record found for today');
    }
    if (record.clockOut) {
        throw new errorHandler_1.BadRequestError('Already clocked out today');
    }
    const now = new Date();
    const clockIn = new Date(record.clockIn);
    const workHours = (now.getTime() - clockIn.getTime()) / (1000 * 60 * 60);
    const totalBreak = record.totalBreak || 0;
    const netWorkHours = workHours - (totalBreak / 60);
    const updated = await database_1.prisma.attendanceRecord.update({
        where: { id: record.id },
        data: {
            clockOut: now,
            clockOutLocation: req.body.location,
            workHours: Math.round(netWorkHours * 100) / 100,
            notes: req.body.notes ? `${record.notes || ''}\n${req.body.notes}` : record.notes,
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /attendance:
 *   post:
 *     tags: [Attendance]
 *     summary: Create/Update attendance record (admin)
 *     security:
 *       - bearerAuth: []
 */
router.post('/', (0, auth_1.requirePermissions)('attendance:create'), (0, validate_1.validate)([
    (0, express_validator_1.body)('employeeId').notEmpty(),
    (0, express_validator_1.body)('date').isISO8601(),
    (0, express_validator_1.body)('status').isIn(['PRESENT', 'ABSENT', 'HALF_DAY', 'LATE', 'EARLY_LEAVE', 'ON_LEAVE', 'HOLIDAY', 'WEEKEND', 'WORK_FROM_HOME']),
    (0, express_validator_1.body)('clockIn').optional().isISO8601(),
    (0, express_validator_1.body)('clockOut').optional().isISO8601(),
    (0, express_validator_1.body)('workHours').optional().isFloat({ min: 0, max: 24 }),
]), async (req, res) => {
    const { employeeId, date, status, clockIn, clockOut, workHours, overtime, notes } = req.body;
    // Verify employee
    const employee = await database_1.prisma.employee.findFirst({
        where: { id: employeeId, tenantId: req.user.tenantId, deletedAt: null },
    });
    if (!employee) {
        throw new errorHandler_1.BadRequestError('Invalid employee');
    }
    const record = await database_1.prisma.attendanceRecord.upsert({
        where: {
            employeeId_date: {
                employeeId,
                date: new Date(date),
            },
        },
        update: {
            status,
            clockIn: clockIn ? new Date(clockIn) : undefined,
            clockOut: clockOut ? new Date(clockOut) : undefined,
            workHours,
            overtime,
            notes,
            source: 'MANUAL',
        },
        create: {
            tenantId: req.user.tenantId,
            employeeId,
            date: new Date(date),
            status,
            clockIn: clockIn ? new Date(clockIn) : undefined,
            clockOut: clockOut ? new Date(clockOut) : undefined,
            workHours,
            overtime,
            notes,
            source: 'MANUAL',
        },
    });
    res.json(record);
});
/**
 * @swagger
 * /attendance/bulk:
 *   post:
 *     tags: [Attendance]
 *     summary: Bulk update attendance records
 *     security:
 *       - bearerAuth: []
 */
router.post('/bulk', (0, auth_1.requirePermissions)('attendance:create'), (0, validate_1.validate)([(0, express_validator_1.body)('records').isArray({ min: 1 })]), async (req, res) => {
    const { records } = req.body;
    const results = { success: 0, failed: 0, errors: [] };
    for (const record of records) {
        try {
            await database_1.prisma.attendanceRecord.upsert({
                where: {
                    employeeId_date: {
                        employeeId: record.employeeId,
                        date: new Date(record.date),
                    },
                },
                update: {
                    status: record.status,
                    clockIn: record.clockIn ? new Date(record.clockIn) : undefined,
                    clockOut: record.clockOut ? new Date(record.clockOut) : undefined,
                    workHours: record.workHours,
                    source: 'MANUAL',
                },
                create: {
                    tenantId: req.user.tenantId,
                    employeeId: record.employeeId,
                    date: new Date(record.date),
                    status: record.status,
                    clockIn: record.clockIn ? new Date(record.clockIn) : undefined,
                    clockOut: record.clockOut ? new Date(record.clockOut) : undefined,
                    workHours: record.workHours,
                    source: 'MANUAL',
                },
            });
            results.success++;
        }
        catch (error) {
            results.failed++;
            results.errors.push({
                employeeId: record.employeeId,
                date: record.date,
                error: error.message,
            });
        }
    }
    res.json(results);
});
/**
 * @swagger
 * /attendance/summary:
 *   get:
 *     tags: [Attendance]
 *     summary: Get attendance summary
 *     security:
 *       - bearerAuth: []
 */
router.get('/summary', (0, auth_1.requirePermissions)('attendance:read'), async (req, res) => {
    const startDate = req.query.startDate || (0, dayjs_1.default)().startOf('month').format('YYYY-MM-DD');
    const endDate = req.query.endDate || (0, dayjs_1.default)().endOf('month').format('YYYY-MM-DD');
    const departmentId = req.query.departmentId;
    const where = {
        tenantId: req.user.tenantId,
        date: {
            gte: new Date(startDate),
            lte: new Date(endDate),
        },
    };
    if (departmentId) {
        where.employee = { departmentId };
    }
    const [totalRecords, statusCounts, avgWorkHours] = await Promise.all([
        database_1.prisma.attendanceRecord.count({ where }),
        database_1.prisma.attendanceRecord.groupBy({
            by: ['status'],
            where,
            _count: true,
        }),
        database_1.prisma.attendanceRecord.aggregate({
            where: { ...where, workHours: { not: null } },
            _avg: { workHours: true },
        }),
    ]);
    res.json({
        totalRecords,
        statusCounts: statusCounts.reduce((acc, s) => ({ ...acc, [s.status]: s._count }), {}),
        avgWorkHours: avgWorkHours._avg.workHours || 0,
        period: { startDate, endDate },
    });
});
exports.default = router;
//# sourceMappingURL=attendance.routes.js.map