import { Router } from 'express';
import { body, query } from 'express-validator';
import dayjs from 'dayjs';
import { Types } from 'mongoose';
import { tenantToday } from '../services/tenant-time';
import { db, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { BadRequestError, ForbiddenError } from '../middleware/errorHandler';
import { ownAndTeamIds, seesWholeCompany } from '../services/access-scope';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

const STATUSES = ['PRESENT', 'ABSENT', 'HALF_DAY', 'LATE', 'EARLY_LEAVE', 'ON_LEAVE', 'HOLIDAY', 'WEEKEND', 'WORK_FROM_HOME'];

/** HR sees the whole company; everyone else with attendance:read sees themselves and their team. */
const seesEveryone = (req: AuthRequest) => seesWholeCompany(req, 'attendance', 'attendance:update');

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

    if (seesEveryone(req)) {
      if (employeeId) filter.employeeId = employeeId;
    } else {
      const visible = await ownAndTeamIds(req);
      if (employeeId && !visible.includes(String(employeeId))) throw new ForbiddenError('You can only see attendance for yourself and your team');
      filter.employeeId = employeeId || { $in: visible };
    }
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
    tenantId: req.user!.tenantId,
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
 * /attendance/today:
 *   get:
 *     tags: [Attendance]
 *     summary: Today's date at the company, and my own record for it
 *     security:
 *       - bearerAuth: []
 */
router.get('/today', async (req: AuthRequest, res) => {
  const date = await tenantToday(req.user!.tenantId);
  const record = req.user!.employeeId
    ? await db.AttendanceRecord.findOne({ tenantId: req.user!.tenantId, employeeId: req.user!.employeeId, date: new Date(date) })
    : null;
  res.json({ date, hasEmployeeProfile: Boolean(req.user!.employeeId), record });
});

/**
 * @swagger
 * /attendance/report:
 *   get:
 *     tags: [Attendance]
 *     summary: One month of attendance by day, department and person, for the people the caller may see
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/report',
  requirePermissions('attendance:read'),
  validate([query('month').optional().matches(/^\d{4}-(0[1-9]|1[0-2])$/)]),
  async (req: AuthRequest, res) => {
    const month = (req.query.month as string) || (await tenantToday(req.user!.tenantId)).slice(0, 7);
    const start = new Date(`${month}-01`);
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const match: any = {
      tenantId: new Types.ObjectId(req.user!.tenantId),
      date: { $gte: start, $lt: end },
      // Days nobody was expected to come in say nothing about attendance.
      status: { $nin: ['HOLIDAY', 'WEEKEND', 'ON_LEAVE'] },
    };
    if (!seesEveryone(req)) match.employeeId = { $in: (await ownAndTeamIds(req)).map((id) => new Types.ObjectId(id)) };

    const came = { $sum: { $cond: [{ $eq: ['$status', 'ABSENT'] }, 0, 1] } };
    const [byDay, byPerson] = await Promise.all([
      db.AttendanceRecord.aggregate([
        { $match: match },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, records: { $sum: 1 }, came } },
        { $sort: { _id: 1 } },
      ]),
      db.AttendanceRecord.aggregate([
        { $match: match },
        { $group: { _id: '$employeeId', records: { $sum: 1 }, came, late: { $sum: { $cond: [{ $eq: ['$status', 'LATE'] }, 1, 0] } } } },
        { $lookup: { from: 'employees', localField: '_id', foreignField: '_id', as: 'e' } },
        { $unwind: '$e' },
        { $match: { 'e.deletedAt': null } },
        { $lookup: { from: 'departments', localField: 'e.departmentId', foreignField: '_id', as: 'd' } },
        { $project: { records: 1, came: 1, late: 1, name: { $concat: ['$e.firstName', ' ', '$e.lastName'] }, department: { $ifNull: [{ $first: '$d.name' }, 'No department'] } } },
        { $sort: { name: 1 } },
      ]),
    ]);

    const departments = new Map<string, { records: number; came: number }>();
    for (const p of byPerson) {
      const d = departments.get(p.department) || { records: 0, came: 0 };
      departments.set(p.department, { records: d.records + p.records, came: d.came + p.came });
    }
    const rate = (r: { records: number; came: number }) => Math.round((r.came / r.records) * 1000) / 10;
    const person = (p: any) => ({ id: String(p._id), name: p.name, department: p.department });
    res.json({
      month,
      days: byDay.map((d: any) => ({ date: d._id, records: d.records, rate: rate(d) })),
      departments: [...departments].map(([name, d]) => ({ name, rate: rate(d) })).sort((a, b) => b.rate - a.rate),
      late: byPerson.filter((p: any) => p.late > 0).sort((a: any, b: any) => b.late - a.late).slice(0, 10).map((p: any) => ({ ...person(p), late: p.late })),
      fullAttendance: byPerson.filter((p: any) => p.came === p.records).map((p: any) => ({ ...person(p), days: p.records })),
    });
  },
);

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
    body('status').isIn(STATUSES),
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

/** What is wrong with one row of a bulk upload, or an empty string. The same rules as a single record. */
function bulkRowProblem(r: any): string {
  const badDate = (v: unknown) => Number.isNaN(new Date(v as any).getTime());
  if (!r.date || badDate(r.date)) return 'Invalid date';
  if (!STATUSES.includes(r.status)) return `Invalid status. Use one of ${STATUSES.join(', ')}`;
  if ((r.clockIn && badDate(r.clockIn)) || (r.clockOut && badDate(r.clockOut))) return 'Invalid clock-in or clock-out time';
  const hours = [r.workHours, r.overtime ?? r.overtimeHours];
  if (hours.some((h) => h !== undefined && h !== null && !(Number(h) >= 0 && Number(h) <= 24))) return 'Hours must be between 0 and 24';
  return '';
}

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
      deletedAt: null,
    }).select('_id').lean();
    const allowed = new Set(ownEmployees.map((e: any) => String(e._id)));

    for (const record of records) {
      if (!allowed.has(String(record.employeeId))) {
        results.failed++;
        results.errors.push({ employeeId: record.employeeId, date: record.date, error: 'Employee not found' });
        continue;
      }
      const problem = bulkRowProblem(record);
      if (problem) {
        results.failed++;
        results.errors.push({ employeeId: record.employeeId, date: record.date, error: problem });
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
          { upsert: true, new: true, runValidators: true }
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
    const employees = await db.Employee.find({ tenantId: req.user!.tenantId, departmentId }).select('_id');
    filter.employeeId = { $in: employees.map((e: any) => e._id) };
  }
  if (!seesEveryone(req)) {
    const visible = await ownAndTeamIds(req);
    filter.employeeId = { $in: departmentId ? filter.employeeId.$in.filter((id: any) => visible.includes(String(id))) : visible };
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
