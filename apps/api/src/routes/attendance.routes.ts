import { Router } from 'express';
import { body, query } from 'express-validator';
import dayjs from 'dayjs';
import { prisma, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /attendance:
 *   get:
 *     tags: [Attendance]
 *     summary: List attendance records
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  requirePermissions('attendance:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('employeeId').optional(),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('status').optional(),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { employeeId, startDate, endDate, status } = req.query;

    const where: any = {
      tenantId: req.user!.tenantId,
    };

    if (employeeId) where.employeeId = employeeId;
    if (status) where.status = status;
    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate as string);
      if (endDate) where.date.lte = new Date(endDate as string);
    }

    const result = await paginate(
      prisma.attendanceRecord,
      {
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
      },
      page,
      limit,
    );

    res.json(result);
  },
);

/**
 * @swagger
 * /attendance/my:
 *   get:
 *     tags: [Attendance]
 *     summary: Get my attendance records
 *     security:
 *       - bearerAuth: []
 */
router.get('/my', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) {
    throw new BadRequestError('No employee profile linked');
  }

  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const startDate = req.query.startDate as string || dayjs().startOf('month').format('YYYY-MM-DD');
  const endDate = req.query.endDate as string || dayjs().endOf('month').format('YYYY-MM-DD');

  const result = await paginate(
    prisma.attendanceRecord,
    {
      where: {
        employeeId: req.user!.employeeId,
        date: {
          gte: new Date(startDate),
          lte: new Date(endDate),
        },
      },
      orderBy: { date: 'desc' },
    },
    page,
    limit,
  );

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
router.post(
  '/clock-in',
  validate([
    body('location').optional(),
    body('notes').optional(),
  ]),
  async (req: AuthRequest, res) => {
    if (!req.user!.employeeId) {
      throw new BadRequestError('No employee profile linked');
    }

    const today = dayjs().format('YYYY-MM-DD');

    // Check existing record
    const existing = await prisma.attendanceRecord.findFirst({
      where: {
        employeeId: req.user!.employeeId,
        date: new Date(today),
      },
    });

    if (existing && existing.clockIn) {
      throw new BadRequestError('Already clocked in today');
    }

    const now = new Date();

    const record = existing
      ? await prisma.attendanceRecord.update({
          where: { id: existing.id },
          data: {
            clockIn: now,
            clockInLocation: req.body.location,
            source: 'WEB_PORTAL',
          },
        })
      : await prisma.attendanceRecord.create({
          data: {
            tenantId: req.user!.tenantId,
            employeeId: req.user!.employeeId,
            date: new Date(today),
            clockIn: now,
            clockInLocation: req.body.location,
            status: 'PRESENT',
            source: 'WEB_PORTAL',
            notes: req.body.notes,
          },
        });

    res.json(record);
  },
);

/**
 * @swagger
 * /attendance/clock-out:
 *   post:
 *     tags: [Attendance]
 *     summary: Clock out
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/clock-out',
  validate([
    body('location').optional(),
    body('notes').optional(),
  ]),
  async (req: AuthRequest, res) => {
    if (!req.user!.employeeId) {
      throw new BadRequestError('No employee profile linked');
    }

    const today = dayjs().format('YYYY-MM-DD');

    const record = await prisma.attendanceRecord.findFirst({
      where: {
        employeeId: req.user!.employeeId,
        date: new Date(today),
      },
    });

    if (!record || !record.clockIn) {
      throw new BadRequestError('No clock-in record found for today');
    }

    if (record.clockOut) {
      throw new BadRequestError('Already clocked out today');
    }

    const now = new Date();
    const clockIn = new Date(record.clockIn);
    const workHours = (now.getTime() - clockIn.getTime()) / (1000 * 60 * 60);
    const totalBreak = record.totalBreak || 0;
    const netWorkHours = workHours - (totalBreak / 60);

    const updated = await prisma.attendanceRecord.update({
      where: { id: record.id },
      data: {
        clockOut: now,
        clockOutLocation: req.body.location,
        workHours: Math.round(netWorkHours * 100) / 100,
        notes: req.body.notes ? `${record.notes || ''}\n${req.body.notes}` : record.notes,
      },
    });

    res.json(updated);
  },
);

/**
 * @swagger
 * /attendance:
 *   post:
 *     tags: [Attendance]
 *     summary: Create/Update attendance record (admin)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  requirePermissions('attendance:create'),
  validate([
    body('employeeId').notEmpty(),
    body('date').isISO8601(),
    body('status').isIn(['PRESENT', 'ABSENT', 'HALF_DAY', 'LATE', 'EARLY_LEAVE', 'ON_LEAVE', 'HOLIDAY', 'WEEKEND', 'WORK_FROM_HOME']),
    body('clockIn').optional().isISO8601(),
    body('clockOut').optional().isISO8601(),
    body('workHours').optional().isFloat({ min: 0, max: 24 }),
  ]),
  async (req: AuthRequest, res) => {
    const { employeeId, date, status, clockIn, clockOut, workHours, overtime, notes } = req.body;

    // Verify employee
    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, tenantId: req.user!.tenantId, deletedAt: null },
    });

    if (!employee) {
      throw new BadRequestError('Invalid employee');
    }

    const record = await prisma.attendanceRecord.upsert({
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
        tenantId: req.user!.tenantId,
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
  },
);

/**
 * @swagger
 * /attendance/bulk:
 *   post:
 *     tags: [Attendance]
 *     summary: Bulk update attendance records
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/bulk',
  requirePermissions('attendance:create'),
  validate([body('records').isArray({ min: 1 })]),
  async (req: AuthRequest, res) => {
    const { records } = req.body;
    const results = { success: 0, failed: 0, errors: [] as any[] };

    for (const record of records) {
      try {
        await prisma.attendanceRecord.upsert({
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
            tenantId: req.user!.tenantId,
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
      } catch (error: any) {
        results.failed++;
        results.errors.push({
          employeeId: record.employeeId,
          date: record.date,
          error: error.message,
        });
      }
    }

    res.json(results);
  },
);

/**
 * @swagger
 * /attendance/summary:
 *   get:
 *     tags: [Attendance]
 *     summary: Get attendance summary
 *     security:
 *       - bearerAuth: []
 */
router.get('/summary', requirePermissions('attendance:read'), async (req: AuthRequest, res) => {
  const startDate = req.query.startDate as string || dayjs().startOf('month').format('YYYY-MM-DD');
  const endDate = req.query.endDate as string || dayjs().endOf('month').format('YYYY-MM-DD');
  const departmentId = req.query.departmentId as string;

  const where: any = {
    tenantId: req.user!.tenantId,
    date: {
      gte: new Date(startDate),
      lte: new Date(endDate),
    },
  };

  if (departmentId) {
    where.employee = { departmentId };
  }

  const [totalRecords, statusCounts, avgWorkHours] = await Promise.all([
    prisma.attendanceRecord.count({ where }),
    prisma.attendanceRecord.groupBy({
      by: ['status'],
      where,
      _count: true,
    }),
    prisma.attendanceRecord.aggregate({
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

export default router;
