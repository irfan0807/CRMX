import { Router } from 'express';
import { Types } from 'mongoose';
import { body, query } from 'express-validator';
import { db, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { tenantToday } from '../services/tenant-time';
import { answerQuestion, headcountByDepartment } from '../services/analytics-answers';

const router: ReturnType<typeof Router> = Router();

// Money and people counts leave out deleted records; dates are whole days in UTC, as attendance,
// hire dates and pay periods are stored.
const yearRange = (year: number) => ({ $gte: new Date(Date.UTC(year, 0, 1)), $lt: new Date(Date.UTC(year + 1, 0, 1)) });

router.use(authenticate);

/**
 * @swagger
 * /analytics/dashboard:
 *   get:
 *     tags: [Analytics]
 *     summary: Get main dashboard analytics
 *     security:
 *       - bearerAuth: []
 */
router.get('/dashboard', requirePermissions('analytics:read'), async (req: AuthRequest, res) => {
  const tenantId = new Types.ObjectId(req.user!.tenantId);

  // Employee statistics using aggregation
  const employeeStats = await db.Employee.aggregate([
    { $match: { tenantId, deletedAt: null } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const totalEmployees = employeeStats.reduce((sum: number, s: any) => sum + s.count, 0);
  const activeEmployees = employeeStats.find((s: any) => s._id === 'ACTIVE')?.count || 0;

  // Department distribution
  const departmentDistribution = await db.Employee.aggregate([
    { $match: { tenantId, status: 'ACTIVE', deletedAt: null } },
    { $group: { _id: '$departmentId', count: { $sum: 1 } } },
  ]);

  const departmentIds = departmentDistribution
    .map((d: any) => d._id)
    .filter(Boolean);

  const departments = await db.Department.find({
    tenantId,
    _id: { $in: departmentIds },
  }).select('_id name');

  const deptMap = new Map(departments.map((d: any) => [d._id.toString(), d.name]));
  const employeesByDepartment = departmentDistribution.map((d: any) => ({
    department: deptMap.get(d._id?.toString()) || 'Unassigned',
    count: d.count,
  }));

  // Today's attendance
  // The day it is at the company, not on the server
  const today = new Date(await tenantToday(req.user!.tenantId));
  const tomorrow = new Date(today.getTime() + 86400000);
  const todayAttendance = await db.AttendanceRecord.aggregate([
    { $match: { tenantId, date: { $gte: today, $lt: tomorrow } } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const presentStatuses = ['PRESENT', 'LATE', 'HALF_DAY', 'EARLY_LEAVE', 'WORK_FROM_HOME'];
  const presentToday = todayAttendance
    .filter((a: any) => presentStatuses.includes(a._id))
    .reduce((sum: number, a: any) => sum + a.count, 0);

  // Pending leave requests
  const pendingLeaves = await db.LeaveRequest.countDocuments({
    tenantId,
    status: 'PENDING',
  });

  // Employees on leave today
  const onLeaveToday = await db.LeaveRequest.countDocuments({
    tenantId,
    status: 'APPROVED',
    startDate: { $lte: today },
    endDate: { $gte: today },
  });

  // Recent hires (last 30 days)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const recentHires = await db.Employee.countDocuments({
    tenantId,
    deletedAt: null,
    hireDate: { $gte: thirtyDaysAgo },
  });

  // Upcoming birthdays (next 7 days)
  const nextWeek = new Date(today.getTime() + 7 * 86400000);

  const allActiveEmployees = await db.Employee.find({
    tenantId,
    deletedAt: null,
    status: 'ACTIVE',
    dateOfBirth: { $ne: null },
  })
    .select('firstName lastName dateOfBirth avatar departmentId')
    .populate('departmentId', 'name');

  const upcomingBirthdays = allActiveEmployees
    .filter((e: any) => {
      if (!e.dateOfBirth) return false;
      const bday = new Date(e.dateOfBirth);
      // Next year's too, so a birthday on 2 January shows in the last days of December.
      return [today.getUTCFullYear(), today.getUTCFullYear() + 1]
        .map((y) => new Date(Date.UTC(y, bday.getUTCMonth(), bday.getUTCDate())))
        .some((d) => d >= today && d <= nextWeek);
    })
    .slice(0, 5)
    .map((e: any) => ({
      id: e._id,
      firstName: e.firstName,
      lastName: e.lastName,
      dateOfBirth: e.dateOfBirth,
      avatar: e.avatar,
      department: e.departmentId ? { name: e.departmentId.name } : null,
    }));

  // Asset statistics
  const assetStats = await db.Asset.aggregate([
    { $match: { tenantId } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const recentExits = await db.Employee.countDocuments({
    tenantId,
    terminationDate: { $gte: thirtyDaysAgo, $lte: new Date() },
  });

  // Net pay of the two most recent payroll months, by pay period start.
  const payrollMonths = await db.Payslip.aggregate([
    { $match: { tenantId, status: { $ne: 'CANCELLED' } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$payPeriodStart' } },
        net: { $sum: '$netSalary' },
        gross: { $sum: '$grossSalary' },
        payslips: { $sum: 1 },
      },
    },
    { $sort: { _id: -1 } },
    { $limit: 2 },
  ]);
  const [latestPay, previousPay] = payrollMonths;

  const recentActivity = await db.AuditLog.find({ tenantId })
    .sort({ createdAt: -1 })
    .limit(6)
    .select('action entityType description createdAt userId')
    .populate({ path: 'user', select: 'firstName lastName' })
    .lean();

  const latestAnnouncements = await db.Announcement.find({
    tenantId,
    isActive: true,
    deletedAt: null,
    $and: [
      { $or: [{ publishAt: null }, { publishAt: { $lte: new Date() } }] },
      { $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] },
    ],
  })
    .sort({ isPinned: -1, publishAt: -1 })
    .limit(3)
    .select('title content isPinned publishAt createdAt')
    .lean();

  res.json({
    employees: {
      total: totalEmployees,
      active: activeEmployees,
      byDepartment: employeesByDepartment,
      recentHires,
      recentExits,
    },
    attendance: {
      today: todayAttendance,
      presentToday,
      attendanceRate: activeEmployees ? Math.round((presentToday / activeEmployees) * 1000) / 10 : 0,
      onLeave: onLeaveToday,
    },
    payroll: latestPay
      ? {
          month: latestPay._id,
          net: latestPay.net,
          gross: latestPay.gross,
          payslips: latestPay.payslips,
          previousMonth: previousPay?._id ?? null,
          previousNet: previousPay?.net ?? null,
        }
      : null,
    recentActivity: recentActivity.map((a: any) => ({
      action: a.action,
      entityType: a.entityType,
      description: a.description,
      createdAt: a.createdAt,
      user: a.user ? { firstName: a.user.firstName, lastName: a.user.lastName } : null,
    })),
    announcements: latestAnnouncements.map((a: any) => ({
      id: String(a._id),
      title: a.title,
      content: a.content,
      isPinned: a.isPinned,
      publishAt: a.publishAt || a.createdAt,
    })),
    leaves: {
      pending: pendingLeaves,
    },
    birthdays: upcomingBirthdays,
    assets: assetStats,
  });
});

/**
 * @swagger
 * /analytics/hr:
 *   get:
 *     tags: [Analytics]
 *     summary: Get HR analytics
 *     security:
 *       - bearerAuth: []
 */
router.get('/hr', requirePermissions('analytics:read'), async (req: AuthRequest, res) => {
  const tenantId = new Types.ObjectId(req.user!.tenantId);
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  // Gender distribution
  const genderDistribution = await db.Employee.aggregate([
    { $match: { tenantId, status: 'ACTIVE', deletedAt: null } },
    { $group: { _id: '$gender', count: { $sum: 1 } } },
  ]);

  // Age distribution
  const employees = await db.Employee.find({
    tenantId,
    deletedAt: null,
    status: 'ACTIVE',
    dateOfBirth: { $ne: null },
  }).select('dateOfBirth');

  const ageGroups: Record<string, number> = { '18-25': 0, '26-35': 0, '36-45': 0, '46-55': 0, '55+': 0 };

  employees.forEach((e: any) => {
    if (!e.dateOfBirth) return;
    const age = Math.floor((Date.now() - e.dateOfBirth.getTime()) / (365.25 * 86400000));
    if (age <= 25) ageGroups['18-25']++;
    else if (age <= 35) ageGroups['26-35']++;
    else if (age <= 45) ageGroups['36-45']++;
    else if (age <= 55) ageGroups['46-55']++;
    else ageGroups['55+']++;
  });

  // Tenure distribution
  const tenureGroups: Record<string, number> = { '<1 year': 0, '1-2 years': 0, '2-5 years': 0, '5-10 years': 0, '10+ years': 0 };
  const allEmployees = await db.Employee.find({
    tenantId,
    deletedAt: null,
    status: 'ACTIVE',
    hireDate: { $ne: null },
  }).select('hireDate');

  allEmployees.forEach((e: any) => {
    if (!e.hireDate) return;
    const yearsOfService = (new Date().getTime() - e.hireDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
    if (yearsOfService < 1) tenureGroups['<1 year']++;
    else if (yearsOfService < 2) tenureGroups['1-2 years']++;
    else if (yearsOfService < 5) tenureGroups['2-5 years']++;
    else if (yearsOfService < 10) tenureGroups['5-10 years']++;
    else tenureGroups['10+ years']++;
  });

  // Monthly hiring trend using aggregation
  const monthlyHires = await db.Employee.aggregate([
    {
      $match: {
        tenantId,
        deletedAt: null,
        hireDate: yearRange(year),
      },
    },
    {
      $group: {
        _id: { $month: '$hireDate' },
        count: { $sum: 1 },
      },
    },
  ]);

  const hiringTrend = Array(12).fill(0);
  monthlyHires.forEach((m: any) => {
    if (m._id) {
      hiringTrend[m._id - 1] = m.count;
    }
  });

  // Turnover data
  const terminations = await db.Employee.countDocuments({
    tenantId,
    terminationDate: yearRange(year),
  });

  // Leavers against everyone employed at some point this year, so it can't pass 100%
  const base = allEmployees.length + terminations;
  const turnoverRate = base > 0 ? Number(((terminations / base) * 100).toFixed(2)) : 0;

  const tenures = allEmployees.map((e: any) => (Date.now() - e.hireDate.getTime()) / (365.25 * 86400000)).filter((y) => y >= 0);
  const averageTenureYears = tenures.length ? Math.round((tenures.reduce((a, b) => a + b, 0) / tenures.length) * 10) / 10 : null;

  // People employed at the end of each of the last 12 months, from hire and leaving dates
  const people = await db.Employee.find({ tenantId, deletedAt: null, hireDate: { $ne: null } }).select('hireDate terminationDate').lean();
  const now = new Date();
  const headcount = Array.from({ length: 12 }, (_, i) => {
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + i + 1, 1));
    const at = i === 11 ? now : end;
    return {
      month: new Date(end.getTime() - 1).toISOString().slice(0, 7),
      count: people.filter((e: any) => e.hireDate < at && (!e.terminationDate || e.terminationDate >= at)).length,
    };
  });

  res.json({
    genderDistribution,
    ageDistribution: ageGroups,
    tenureDistribution: tenureGroups,
    averageTenureYears,
    headcount,
    departments: await headcountByDepartment(tenantId),
    hiringTrend,
    turnover: {
      terminations,
      rate: turnoverRate,
    },
    year,
  });
});

/**
 * @swagger
 * /analytics/attendance:
 *   get:
 *     tags: [Analytics]
 *     summary: Get attendance analytics
 *     security:
 *       - bearerAuth: []
 */
router.get('/attendance', requirePermissions('analytics:read'), async (req: AuthRequest, res) => {
  const tenantId = new Types.ObjectId(req.user!.tenantId);
  const today = await tenantToday(req.user!.tenantId);
  const month = parseInt(req.query.month as string) || Number(today.slice(5, 7));
  const year = parseInt(req.query.year as string) || Number(today.slice(0, 4));

  const startDate = new Date(Date.UTC(year, month - 1, 1));
  const endDate = new Date(Date.UTC(year, month, 1) - 1);

  // Daily attendance summary using aggregation
  const dailyAttendance = await db.AttendanceRecord.aggregate([
    {
      $match: {
        tenantId,
        date: { $gte: startDate, $lte: endDate },
      },
    },
    {
      $group: {
        _id: { date: '$date', status: '$status' },
        count: { $sum: 1 },
      },
    },
  ]);

  // Format by day
  const attendanceByDay: Record<string, Record<string, number>> = {};
  dailyAttendance.forEach((d: any) => {
    const day = d._id.date.toISOString().split('T')[0];
    if (!attendanceByDay[day]) attendanceByDay[day] = {};
    attendanceByDay[day][d._id.status] = d.count;
  });

  // Department-wise attendance using aggregation
  const deptAttendance = await db.AttendanceRecord.aggregate([
    {
      $match: {
        tenantId,
        date: { $gte: startDate, $lte: endDate },
      },
    },
    {
      $lookup: {
        from: 'employees',
        localField: 'employeeId',
        foreignField: '_id',
        as: 'employee',
      },
    },
    { $unwind: '$employee' },
    {
      $lookup: {
        from: 'departments',
        localField: 'employee.departmentId',
        foreignField: '_id',
        as: 'department',
      },
    },
    { $unwind: { path: '$department', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: '$department.name',
        present: {
          $sum: { $cond: [{ $in: ['$status', ['PRESENT', 'LATE', 'EARLY_LEAVE', 'HALF_DAY', 'WORK_FROM_HOME']] }, 1, 0] },
        },
        absent: {
          $sum: { $cond: [{ $eq: ['$status', 'ABSENT'] }, 1, 0] },
        },
        total: { $sum: 1 },
      },
    },
  ]);

  // Late arrivals
  const lateArrivals = await db.AttendanceRecord.countDocuments({
    tenantId,
    date: { $gte: startDate, $lte: endDate },
    status: 'LATE',
  });

  // Early departures
  const earlyDepartures = await db.AttendanceRecord.countDocuments({
    tenantId,
    date: { $gte: startDate, $lte: endDate },
    status: 'EARLY_LEAVE',
  });

  // Average work hours
  const avgWorkHoursResult = await db.AttendanceRecord.aggregate([
    {
      $match: {
        tenantId,
        date: { $gte: startDate, $lte: endDate },
        workHours: { $ne: null },
      },
    },
    {
      $group: {
        _id: null,
        avgWorkHours: { $avg: '$workHours' },
      },
    },
  ]);

  // Overtime hours
  const totalOvertimeResult = await db.AttendanceRecord.aggregate([
    {
      $match: {
        tenantId,
        date: { $gte: startDate, $lte: endDate },
      },
    },
    {
      $group: {
        _id: null,
        totalOvertime: { $sum: '$overtime' },
      },
    },
  ]);

  res.json({
    period: { month, year },
    dailyAttendance: attendanceByDay,
    departmentAttendance: deptAttendance.map((d: any) => ({
      departmentName: d._id || 'Unassigned',
      present: d.present,
      absent: d.absent,
      total: d.total,
    })),
    summary: {
      lateArrivals,
      earlyDepartures,
      avgWorkHours: avgWorkHoursResult.length > 0 ? Number(avgWorkHoursResult[0].avgWorkHours.toFixed(2)) : 0,
      totalOvertime: totalOvertimeResult.length > 0 ? totalOvertimeResult[0].totalOvertime : 0,
    },
  });
});

/**
 * @swagger
 * /analytics/payroll:
 *   get:
 *     tags: [Analytics]
 *     summary: Get payroll analytics
 *     security:
 *       - bearerAuth: []
 */
router.get('/payroll', requirePermissions('analytics:read'), async (req: AuthRequest, res) => {
  const tenantId = new Types.ObjectId(req.user!.tenantId);
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  // Monthly payroll totals using Payslip aggregation
  const monthlyPayroll = await db.Payslip.aggregate([
    {
      $match: {
        tenantId,
        status: 'PAID',
        payPeriodStart: yearRange(year),
      },
    },
    {
      $group: {
        _id: { $month: '$payPeriodStart' },
        totalGross: { $sum: '$grossSalary' },
        totalDeductions: { $sum: '$totalDeductions' },
        totalNet: { $sum: '$netSalary' },
        totalEmployees: { $addToSet: '$employeeId' },
      },
    },
    {
      $project: {
        month: '$_id',
        totalGross: 1,
        totalDeductions: 1,
        totalNet: 1,
        totalEmployees: { $size: '$totalEmployees' },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  // Payroll by department using aggregation
  const deptPayroll = await db.Payslip.aggregate([
    {
      $match: {
        tenantId,
        status: 'PAID',
        payPeriodStart: yearRange(year),
      },
    },
    {
      $lookup: {
        from: 'employees',
        localField: 'employeeId',
        foreignField: '_id',
        as: 'employee',
      },
    },
    { $unwind: '$employee' },
    {
      $lookup: {
        from: 'departments',
        localField: 'employee.departmentId',
        foreignField: '_id',
        as: 'department',
      },
    },
    { $unwind: { path: '$department', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: '$department.name',
        totalGross: { $sum: '$grossSalary' },
        totalNet: { $sum: '$netSalary' },
        avgSalary: { $avg: '$grossSalary' },
        headcount: { $addToSet: '$employeeId' },
      },
    },
    {
      $project: {
        departmentName: '$_id',
        totalGross: 1,
        totalNet: 1,
        avgSalary: 1,
        headcount: { $size: '$headcount' },
      },
    },
    { $sort: { totalGross: -1 } },
  ]);

  // Salary distribution
  const salaries = await db.SalaryRecord.find({
    tenantId,
    status: 'ACTIVE',
  }).select('basicSalary');

  const salaryRanges: Record<string, number> = {
    '< 50K': 0,
    '50K - 100K': 0,
    '100K - 150K': 0,
    '150K - 200K': 0,
    '> 200K': 0,
  };

  salaries.forEach((s: any) => {
    const salary = Number(s.basicSalary);
    if (salary < 50000) salaryRanges['< 50K']++;
    else if (salary < 100000) salaryRanges['50K - 100K']++;
    else if (salary < 150000) salaryRanges['100K - 150K']++;
    else if (salary < 200000) salaryRanges['150K - 200K']++;
    else salaryRanges['> 200K']++;
  });

  // YTD totals
  const ytdTotals = await db.Payslip.aggregate([
    {
      $match: {
        tenantId,
        status: 'PAID',
        payPeriodStart: yearRange(year),
      },
    },
    {
      $group: {
        _id: null,
        totalGross: { $sum: '$grossSalary' },
        totalDeductions: { $sum: '$totalDeductions' },
        totalNet: { $sum: '$netSalary' },
      },
    },
  ]);

  res.json({
    year,
    monthlyPayroll,
    departmentPayroll: deptPayroll,
    salaryDistribution: salaryRanges,
    ytdTotals: {
      totalGross: ytdTotals.length > 0 ? ytdTotals[0].totalGross : 0,
      totalDeductions: ytdTotals.length > 0 ? ytdTotals[0].totalDeductions : 0,
      totalNet: ytdTotals.length > 0 ? ytdTotals[0].totalNet : 0,
    },
  });
});

/**
 * @swagger
 * /analytics/ai/insights:
 *   get:
 *     tags: [Analytics]
 *     summary: Get AI-generated insights
 *     security:
 *       - bearerAuth: []
 */
router.get('/ai/insights', requirePermissions('analytics:read'), async (req: AuthRequest, res) => {
  const tenantId = new Types.ObjectId(req.user!.tenantId);

  // Generate insights on-the-fly since we don't have an Insight model
  const insights = await generateInsights(tenantId);
  res.json(insights);
});

// Helper function to generate insights
async function generateInsights(tenantId: Types.ObjectId) {
  const insights: Array<{ type: string; title: string; description: string; priority: string; category: string }> = [];

  // High turnover alert
  const terminations = await db.Employee.countDocuments({
    tenantId,
    terminationDate: {
      $lte: new Date(),
      $gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000),
    },
  });

  const totalEmployees = await db.Employee.countDocuments({
    tenantId,
    deletedAt: null,
    status: 'ACTIVE',
  });

  const turnoverRate = totalEmployees > 0 ? (terminations / totalEmployees) * 100 : 0;

  if (turnoverRate > 5) {
    insights.push({
      type: 'ALERT',
      title: 'High Employee Turnover Detected',
      description: `${turnoverRate.toFixed(1)}% turnover rate in the last 90 days. Consider reviewing employee satisfaction and retention strategies.`,
      priority: 'HIGH',
      category: 'HR',
    });
  }

  // Attendance anomaly
  const recentAbsences = await db.AttendanceRecord.countDocuments({
    tenantId,
    status: 'ABSENT',
    date: {
      $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
    },
  });

  if (recentAbsences > totalEmployees * 0.1) {
    insights.push({
      type: 'WARNING',
      title: 'Elevated Absence Rate',
      description: `Higher than normal absence rate detected this week. ${recentAbsences} absences recorded.`,
      priority: 'MEDIUM',
      category: 'ATTENDANCE',
    });
  }

  // Pending approvals
  const pendingLeaves = await db.LeaveRequest.countDocuments({
    tenantId,
    status: 'PENDING',
  });

  if (pendingLeaves > 10) {
    insights.push({
      type: 'RECOMMENDATION',
      title: 'Pending Leave Approvals',
      description: `${pendingLeaves} leave requests awaiting approval. Timely processing improves employee satisfaction.`,
      priority: 'MEDIUM',
      category: 'HR',
    });
  }

  // If no issues found, add a positive insight
  if (insights.length === 0) {
    insights.push({
      type: 'INFO',
      title: 'All Systems Normal',
      description: 'No significant HR issues detected. Keep up the good work!',
      priority: 'LOW',
      category: 'GENERAL',
    });
  }

  return insights;
}

/**
 * @swagger
 * /analytics/ai/query:
 *   post:
 *     tags: [Analytics]
 *     summary: Query analytics with natural language
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/ai/query',
  requirePermissions('analytics:read'),
  validate([body('query').isString().trim().isLength({ min: 1, max: 500 })]),
  async (req: AuthRequest, res) => {
    const { query } = req.body;
    const tenantId = new Types.ObjectId(req.user!.tenantId);

    const { answer, data, understood } = await answerQuestion(tenantId, String(query));
    res.json({ query, answer, understood, result: data ?? null });
  },
);

/**
 * @swagger
 * /analytics/snapshots:
 *   post:
 *     tags: [Analytics]
 *     summary: Create analytics snapshot
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/snapshots',
  requirePermissions('analytics:manage'),
  async (req: AuthRequest, res) => {
    const tenantId = new Types.ObjectId(req.user!.tenantId);

    const today = await tenantToday(req.user!.tenantId);
    const year = Number(today.slice(0, 4));

    // Gather all metrics
    const employeeCount = await db.Employee.countDocuments({
      tenantId,
      deletedAt: null,
      status: 'ACTIVE',
    });

    const departmentStats = (await headcountByDepartment(tenantId)).map((d) => ({ department: d.label, count: d.value }));

    const payrollTotal = await db.Payslip.aggregate([
      {
        $match: {
          tenantId,
          status: 'PAID',
          payPeriodStart: yearRange(year),
        },
      },
      {
        $group: {
          _id: null,
          totalNet: { $sum: '$netSalary' },
        },
      },
    ]);

    const snapshot = await db.AnalyticsSnapshot.create({
      tenantId,
      period: today.slice(0, 7),
      metrics: {
        employeeCount,
        departmentStats,
        ytdPayroll: payrollTotal.length > 0 ? payrollTotal[0].totalNet : 0,
        snapshotDate: new Date(),
      },
      createdById: req.user!.id,
    } as any);

    res.status(201).json(snapshot);
  },
);

/**
 * @swagger
 * /analytics/snapshots:
 *   get:
 *     tags: [Analytics]
 *     summary: Get analytics snapshots
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/snapshots',
  requirePermissions('analytics:read'),
  validate([query('page').optional().isInt({ min: 1 }), query('limit').optional().isInt({ min: 1, max: 100 })]),
  async (req: AuthRequest, res) => {
    res.json(await paginate(
      db.AnalyticsSnapshot,
      { tenantId: req.user!.tenantId },
      Number(req.query.page) || 1,
      Number(req.query.limit) || 12,
      { sort: { createdAt: -1 } },
    ));
  },
);

export default router;
