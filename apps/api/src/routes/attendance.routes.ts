import { Router } from 'express';
import { body, query } from 'express-validator';
import dayjs from 'dayjs';
import { tenantToday } from '../services/tenant-time';
import { db, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';

const router: ReturnType<typeof Router> = Router();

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

    const filter: any = {
      tenantId: req.user!.tenantId,
    };

    if (employeeId) filter.employeeId = employeeId;
    if (status) filter.status = status;
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = new Date(startDate as string);
      if (endDate) filter.date.$lte = new Date(endDate as string);
    }

    const result = await paginate(
      db.AttendanceRecord,
      filter,
      page,
      limit,
      { sort: { date: -1 } },
    );

    // Populate employee data
    if (result.data && result.data.length > 0) {
      await db.AttendanceRecord.populate(result.data, {
        path: 'employeeId',
        select: 'firstName lastName employeeNumber departmentId',
        populate: { path: 'departmentId', select: 'name' },
      });
    }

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

  const filter = {
    employeeId: req.user!.employeeId,
    date: {
      $gte: new Date(startDate),
      $lte: new Date(endDate),
    },
  };

  const result = await paginate(
    db.AttendanceRecord,
    filter,
    page,
    limit,
    { sort: { date: -1 } },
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

    // The working day where the company is, not the server's (UTC) day.
    const today = await tenantToday(req.user!.tenantId);

    // Check existing record
    const existing = await db.AttendanceRecord.findOne({
      tenantId: req.user!.tenantId,
      employeeId: req.user!.employeeId,
      date: new Date(today),
    });

    if (existing && existing.clockIn) {
      throw new BadRequestError('Already clocked in today');
    }

    const now = new Date();

    const record = existing
      ? await db.AttendanceRecord.findByIdAndUpdate(
          existing._id,
          {
            clockIn: now,
            clockInLocation: req.body.location,
            source: 'WEB_PORTAL',
          },
          { new: true }
        )
      : await db.AttendanceRecord.create({
          tenantId: req.user!.tenantId,
          employeeId: req.user!.employeeId,
          date: new Date(today),
          clockIn: now,
          clockInLocation: req.body.location,
          status: 'PRESENT',
          source: 'WEB_PORTAL',
          notes: req.body.notes,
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

    const today = await tenantToday(req.user!.tenantId);

    let record = await db.AttendanceRecord.findOne({
      tenantId: req.user!.tenantId,
      employeeId: req.user!.employeeId,
      date: new Date(today),
    });
    // A shift that started yesterday (a night shift) is closed on the day it started.
    if (!record || !record.clockIn) {
      const open = await db.AttendanceRecord.findOne({
        tenantId: req.user!.tenantId,
        employeeId: req.user!.employeeId,
        date: { $lt: new Date(today) },
        clockIn: { $gte: new Date(Date.now() - 20 * 60 * 60 * 1000) },
        clockOut: null,
      }).sort({ clockIn: -1 });
      if (open) record = open;
    }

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

    const updated = await db.AttendanceRecord.findByIdAndUpdate(
      record._id,
      {
        clockOut: now,
        clockOutLocation: req.body.location,
        workHours: Math.round(netWorkHours * 100) / 100,
        notes: req.body.notes ? `${record.notes || ''}\n${req.body.notes}` : record.notes,
      },
      { new: true }
    );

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
    const employee = await db.Employee.findOne({
      _id: employeeId,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    });

    if (!employee) {
      throw new BadRequestError('Invalid employee');
    }

    const record = await db.AttendanceRecord.findOneAndUpdate(
      {
        employeeId,
        date: new Date(date),
      },
      {
        $set: {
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
      },
      { upsert: true, new: true }
    );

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

    // Only employees of the caller's own company may be written.
    const requestedIds = [...new Set(records.map((r: any) => String(r.employeeId)))]
      .filter((id) => /^[a-f0-9]{24}$/i.test(id as string));
    const ownEmployees = await db.Employee.find({
      _id: { $in: requestedIds },
      tenantId: req.user!.tenantId,
    }).select('_id').lean();
    const allowed = new Set(ownEmployees.map((e: any) => String(e._id)));

    for (const record of records) {
      if (!allowed.has(String(record.employeeId))) {
        results.failed++;
        results.errors.push({ employeeId: record.employeeId, date: record.date, error: 'Employee not found' });
        continue;
      }
      try {
        await db.AttendanceRecord.findOneAndUpdate(
          {
            tenantId: req.user!.tenantId,
            employeeId: record.employeeId,
            date: new Date(record.date),
          },
          {
            $set: {
              tenantId: req.user!.tenantId,
              employeeId: record.employeeId,
              date: new Date(record.date),
              status: record.status,
              clockIn: record.clockIn ? new Date(record.clockIn) : undefined,
              clockOut: record.clockOut ? new Date(record.clockOut) : undefined,
              workHours: record.workHours,
              ...((record.overtime ?? record.overtimeHours) !== undefined ? { overtime: record.overtime ?? record.overtimeHours } : {}),
              source: 'MANUAL',
            },
          },
          { upsert: true, new: true }
        );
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

  const filter: any = {
    tenantId: req.user!.tenantId,
    date: {
      $gte: new Date(startDate),
      $lte: new Date(endDate),
    },
  };

  // If departmentId is specified, we need to find employees first
  if (departmentId) {
    const employees = await db.Employee.find({ departmentId }).select('_id');
    filter.employeeId = { $in: employees.map((e: any) => e._id) };
  }

  const [totalRecords, statusCounts, avgWorkHoursResult] = await Promise.all([
    db.AttendanceRecord.countDocuments(filter),
    db.AttendanceRecord.aggregate([
      { $match: filter },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    db.AttendanceRecord.aggregate([
      { $match: { ...filter, workHours: { $ne: null } } },
      { $group: { _id: null, avgWorkHours: { $avg: '$workHours' } } },
    ]),
  ]);

  const statusCountsMap = statusCounts.reduce((acc: any, s: any) => ({ ...acc, [s._id]: s.count }), {});
  const avgWorkHours = avgWorkHoursResult.length > 0 ? avgWorkHoursResult[0].avgWorkHours : 0;

  res.json({
    totalRecords,
    statusCounts: statusCountsMap,
    avgWorkHours: avgWorkHours || 0,
    period: { startDate, endDate },
  });
});

export default router;
