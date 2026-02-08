import { Router } from 'express';
import { body, query } from 'express-validator';
import { prisma, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';
import { config } from '../config';

const router = Router();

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
  const tenantId = req.user!.tenantId;

  // Employee statistics
  const employeeStats = await prisma.employee.groupBy({
    by: ['status'],
    where: { tenantId },
    _count: true,
  });

  const totalEmployees = employeeStats.reduce((sum, s) => sum + s._count, 0);
  const activeEmployees = employeeStats.find((s) => s.status === 'ACTIVE')?._count || 0;

  // Department distribution
  const departmentDistribution = await prisma.employee.groupBy({
    by: ['departmentId'],
    where: { tenantId, status: 'ACTIVE' },
    _count: true,
  });

  const departments = await prisma.department.findMany({
    where: { tenantId, id: { in: departmentDistribution.map((d) => d.departmentId).filter(Boolean) as string[] } },
    select: { id: true, name: true },
  });

  const deptMap = new Map(departments.map((d) => [d.id, d.name]));
  const employeesByDepartment = departmentDistribution.map((d) => ({
    department: deptMap.get(d.departmentId || '') || 'Unassigned',
    count: d._count,
  }));

  // Today's attendance
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const todayAttendance = await prisma.attendanceRecord.groupBy({
    by: ['status'],
    where: {
      tenantId,
      date: today,
    },
    _count: true,
  });

  // Pending leave requests
  const pendingLeaves = await prisma.leaveRequest.count({
    where: { tenantId, status: 'PENDING' },
  });

  // Employees on leave today
  const onLeaveToday = await prisma.leaveRequest.count({
    where: {
      tenantId,
      status: 'APPROVED',
      startDate: { lte: today },
      endDate: { gte: today },
    },
  });

  // Recent hires (last 30 days)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const recentHires = await prisma.employee.count({
    where: {
      tenantId,
      hireDate: { gte: thirtyDaysAgo },
    },
  });

  // Upcoming birthdays (next 7 days)
  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 7);

  const upcomingBirthdays = await prisma.employee.findMany({
    where: {
      tenantId,
      status: 'ACTIVE',
      dateOfBirth: { not: null },
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      dateOfBirth: true,
      avatar: true,
      department: { select: { name: true } },
    },
  }).then((employees) =>
    employees.filter((e) => {
      if (!e.dateOfBirth) return false;
      const bday = new Date(e.dateOfBirth);
      const thisYearBday = new Date(today.getFullYear(), bday.getMonth(), bday.getDate());
      return thisYearBday >= today && thisYearBday <= nextWeek;
    }).slice(0, 5)
  );

  // Asset statistics
  const assetStats = await prisma.asset.groupBy({
    by: ['status'],
    where: { tenantId },
    _count: true,
  });

  res.json({
    employees: {
      total: totalEmployees,
      active: activeEmployees,
      byDepartment: employeesByDepartment,
      recentHires,
    },
    attendance: {
      today: todayAttendance,
      onLeave: onLeaveToday,
    },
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
  const tenantId = req.user!.tenantId;
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  // Gender distribution
  const genderDistribution = await prisma.employee.groupBy({
    by: ['gender'],
    where: { tenantId, status: 'ACTIVE' },
    _count: true,
  });

  // Age distribution
  const employees = await prisma.employee.findMany({
    where: { tenantId, status: 'ACTIVE', dateOfBirth: { not: null } },
    select: { dateOfBirth: true },
  });

  const ageGroups = { '18-25': 0, '26-35': 0, '36-45': 0, '46-55': 0, '55+': 0 };
  const currentYear = new Date().getFullYear();

  employees.forEach((e) => {
    if (!e.dateOfBirth) return;
    const age = currentYear - e.dateOfBirth.getFullYear();
    if (age <= 25) ageGroups['18-25']++;
    else if (age <= 35) ageGroups['26-35']++;
    else if (age <= 45) ageGroups['36-45']++;
    else if (age <= 55) ageGroups['46-55']++;
    else ageGroups['55+']++;
  });

  // Tenure distribution
  const tenureGroups = { '<1 year': 0, '1-2 years': 0, '2-5 years': 0, '5-10 years': 0, '10+ years': 0 };
  const allEmployees = await prisma.employee.findMany({
    where: { tenantId, status: 'ACTIVE', hireDate: { not: null } },
    select: { hireDate: true },
  });

  allEmployees.forEach((e) => {
    if (!e.hireDate) return;
    const yearsOfService = (new Date().getTime() - e.hireDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
    if (yearsOfService < 1) tenureGroups['<1 year']++;
    else if (yearsOfService < 2) tenureGroups['1-2 years']++;
    else if (yearsOfService < 5) tenureGroups['2-5 years']++;
    else if (yearsOfService < 10) tenureGroups['5-10 years']++;
    else tenureGroups['10+ years']++;
  });

  // Monthly hiring trend
  const monthlyHires = await prisma.employee.groupBy({
    by: ['hireDate'],
    where: {
      tenantId,
      hireDate: {
        gte: new Date(`${year}-01-01`),
        lte: new Date(`${year}-12-31`),
      },
    },
    _count: true,
  });

  const hiringTrend = Array(12).fill(0);
  monthlyHires.forEach((m) => {
    if (m.hireDate) {
      const month = m.hireDate.getMonth();
      hiringTrend[month] += m._count;
    }
  });

  // Turnover data
  const terminations = await prisma.employee.count({
    where: {
      tenantId,
      status: 'TERMINATED',
      terminationDate: {
        gte: new Date(`${year}-01-01`),
        lte: new Date(`${year}-12-31`),
      },
    },
  });

  const avgHeadcount = allEmployees.length;
  const turnoverRate = avgHeadcount > 0 ? ((terminations / avgHeadcount) * 100).toFixed(2) : 0;

  res.json({
    genderDistribution,
    ageDistribution: ageGroups,
    tenureDistribution: tenureGroups,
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
  const tenantId = req.user!.tenantId;
  const month = parseInt(req.query.month as string) || new Date().getMonth() + 1;
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0);

  // Daily attendance summary
  const dailyAttendance = await prisma.attendanceRecord.groupBy({
    by: ['date', 'status'],
    where: {
      tenantId,
      date: { gte: startDate, lte: endDate },
    },
    _count: true,
  });

  // Format by day
  const attendanceByDay: Record<string, Record<string, number>> = {};
  dailyAttendance.forEach((d) => {
    const day = d.date.toISOString().split('T')[0];
    if (!attendanceByDay[day]) attendanceByDay[day] = {};
    attendanceByDay[day][d.status] = d._count;
  });

  // Department-wise attendance
  const deptAttendance = await prisma.$queryRaw<
    { departmentName: string; present: number; absent: number; total: number }[]
  >`
    SELECT 
      d.name as "departmentName",
      COUNT(CASE WHEN ar.status = 'PRESENT' THEN 1 END) as present,
      COUNT(CASE WHEN ar.status = 'ABSENT' THEN 1 END) as absent,
      COUNT(*) as total
    FROM "AttendanceRecord" ar
    JOIN "Employee" e ON ar."employeeId" = e.id
    JOIN "Department" d ON e."departmentId" = d.id
    WHERE ar."tenantId" = ${tenantId}
      AND ar.date >= ${startDate}
      AND ar.date <= ${endDate}
    GROUP BY d.name
  `;

  // Late arrivals
  const lateArrivals = await prisma.attendanceRecord.count({
    where: {
      tenantId,
      date: { gte: startDate, lte: endDate },
      isLate: true,
    },
  });

  // Early departures
  const earlyDepartures = await prisma.attendanceRecord.count({
    where: {
      tenantId,
      date: { gte: startDate, lte: endDate },
      isEarlyDeparture: true,
    },
  });

  // Average work hours
  const avgWorkHours = await prisma.attendanceRecord.aggregate({
    where: {
      tenantId,
      date: { gte: startDate, lte: endDate },
      workHours: { not: null },
    },
    _avg: { workHours: true },
  });

  // Overtime hours
  const totalOvertime = await prisma.attendanceRecord.aggregate({
    where: {
      tenantId,
      date: { gte: startDate, lte: endDate },
    },
    _sum: { overtimeHours: true },
  });

  res.json({
    period: { month, year },
    dailyAttendance: attendanceByDay,
    departmentAttendance: deptAttendance,
    summary: {
      lateArrivals,
      earlyDepartures,
      avgWorkHours: avgWorkHours._avg.workHours?.toFixed(2) || 0,
      totalOvertime: totalOvertime._sum.overtimeHours || 0,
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
  const tenantId = req.user!.tenantId;
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  // Monthly payroll totals
  const monthlyPayroll = await prisma.payrollRun.findMany({
    where: {
      tenantId,
      status: 'PROCESSED',
      periodStart: {
        gte: new Date(`${year}-01-01`),
        lte: new Date(`${year}-12-31`),
      },
    },
    select: {
      periodStart: true,
      totalGross: true,
      totalDeductions: true,
      totalNet: true,
      totalEmployees: true,
    },
    orderBy: { periodStart: 'asc' },
  });

  // Payroll by department
  const deptPayroll = await prisma.$queryRaw<
    { departmentName: string; totalGross: number; avgSalary: number; headcount: number }[]
  >`
    SELECT 
      d.name as "departmentName",
      SUM(p."netPay") as "totalGross",
      AVG(p."netPay") as "avgSalary",
      COUNT(DISTINCT p."employeeId") as headcount
    FROM "Payslip" p
    JOIN "Employee" e ON p."employeeId" = e.id
    JOIN "Department" d ON e."departmentId" = d.id
    WHERE p."tenantId" = ${tenantId}
      AND p.status = 'PAID'
      AND p."payDate" >= ${new Date(`${year}-01-01`)}
      AND p."payDate" <= ${new Date(`${year}-12-31`)}
    GROUP BY d.name
    ORDER BY "totalGross" DESC
  `;

  // Salary distribution
  const salaries = await prisma.salaryRecord.findMany({
    where: {
      tenantId,
      status: 'ACTIVE',
    },
    select: { basicSalary: true },
  });

  const salaryRanges = {
    '< 50K': 0,
    '50K - 100K': 0,
    '100K - 150K': 0,
    '150K - 200K': 0,
    '> 200K': 0,
  };

  salaries.forEach((s) => {
    const salary = Number(s.basicSalary);
    if (salary < 50000) salaryRanges['< 50K']++;
    else if (salary < 100000) salaryRanges['50K - 100K']++;
    else if (salary < 150000) salaryRanges['100K - 150K']++;
    else if (salary < 200000) salaryRanges['150K - 200K']++;
    else salaryRanges['> 200K']++;
  });

  // YTD totals
  const ytdTotals = await prisma.payrollRun.aggregate({
    where: {
      tenantId,
      status: 'PROCESSED',
      periodStart: {
        gte: new Date(`${year}-01-01`),
        lte: new Date(`${year}-12-31`),
      },
    },
    _sum: {
      totalGross: true,
      totalDeductions: true,
      totalNet: true,
    },
  });

  res.json({
    year,
    monthlyPayroll,
    departmentPayroll: deptPayroll,
    salaryDistribution: salaryRanges,
    ytdTotals: {
      totalGross: ytdTotals._sum.totalGross || 0,
      totalDeductions: ytdTotals._sum.totalDeductions || 0,
      totalNet: ytdTotals._sum.totalNet || 0,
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
  const tenantId = req.user!.tenantId;

  // Get recent insights
  const insights = await prisma.insight.findMany({
    where: {
      tenantId,
      isActive: true,
    },
    orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    take: 10,
  });

  // Generate new insights if none recent
  if (insights.length === 0) {
    const generatedInsights = await generateInsights(tenantId);
    res.json(generatedInsights);
    return;
  }

  res.json(insights);
});

// Helper function to generate insights
async function generateInsights(tenantId: string) {
  const insights: Array<{ type: string; title: string; description: string; priority: string; category: string }> = [];

  // High turnover alert
  const terminations = await prisma.employee.count({
    where: {
      tenantId,
      status: 'TERMINATED',
      terminationDate: {
        gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000),
      },
    },
  });

  const totalEmployees = await prisma.employee.count({
    where: { tenantId, status: 'ACTIVE' },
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
  const recentAbsences = await prisma.attendanceRecord.count({
    where: {
      tenantId,
      status: 'ABSENT',
      date: {
        gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      },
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

  // Leave balance reminder
  const lowLeaveBalances = await prisma.leaveBalance.count({
    where: {
      employee: { tenantId, status: 'ACTIVE' },
      year: new Date().getFullYear(),
    },
  });

  // Pending approvals
  const pendingLeaves = await prisma.leaveRequest.count({
    where: { tenantId, status: 'PENDING' },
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

  // Performance review reminders
  const overdueReviews = await prisma.performanceReview.count({
    where: {
      tenantId,
      status: { in: ['PENDING', 'IN_PROGRESS'] },
      dueDate: { lt: new Date() },
    },
  });

  if (overdueReviews > 0) {
    insights.push({
      type: 'ALERT',
      title: 'Overdue Performance Reviews',
      description: `${overdueReviews} performance reviews are past their due date. Prompt completion ensures accurate evaluations.`,
      priority: 'HIGH',
      category: 'PERFORMANCE',
    });
  }

  // Save generated insights
  for (const insight of insights) {
    await prisma.insight.create({
      data: {
        tenantId,
        ...insight,
        isActive: true,
      },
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
  validate([body('query').notEmpty()]),
  async (req: AuthRequest, res) => {
    const { query } = req.body;
    const tenantId = req.user!.tenantId;

    // Log the query
    const aiQuery = await prisma.aiQuery.create({
      data: {
        tenantId,
        userId: req.user!.id,
        queryText: query,
        status: 'PROCESSING',
      },
    });

    // Simple query parsing (in production, this would use NLP/LLM)
    let result: any = null;
    const lowerQuery = query.toLowerCase();

    if (lowerQuery.includes('employee') && lowerQuery.includes('count')) {
      result = await prisma.employee.count({
        where: { tenantId, status: 'ACTIVE' },
      });
    } else if (lowerQuery.includes('attendance') && lowerQuery.includes('today')) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      result = await prisma.attendanceRecord.groupBy({
        by: ['status'],
        where: { tenantId, date: today },
        _count: true,
      });
    } else if (lowerQuery.includes('leave') && lowerQuery.includes('pending')) {
      result = await prisma.leaveRequest.count({
        where: { tenantId, status: 'PENDING' },
      });
    } else if (lowerQuery.includes('department')) {
      result = await prisma.employee.groupBy({
        by: ['departmentId'],
        where: { tenantId, status: 'ACTIVE' },
        _count: true,
      });
    } else {
      result = {
        message: 'Query not understood. Try asking about employee count, attendance today, pending leaves, or department distribution.',
      };
    }

    // Update query with result
    await prisma.aiQuery.update({
      where: { id: aiQuery.id },
      data: {
        status: 'COMPLETED',
        response: result,
        completedAt: new Date(),
      },
    });

    res.json({
      query,
      result,
      queryId: aiQuery.id,
    });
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
    const tenantId = req.user!.tenantId;

    // Gather all metrics
    const employeeCount = await prisma.employee.count({
      where: { tenantId, status: 'ACTIVE' },
    });

    const departmentStats = await prisma.employee.groupBy({
      by: ['departmentId'],
      where: { tenantId, status: 'ACTIVE' },
      _count: true,
    });

    const payrollTotal = await prisma.payrollRun.aggregate({
      where: {
        tenantId,
        status: 'PROCESSED',
        periodStart: {
          gte: new Date(new Date().getFullYear(), 0, 1),
        },
      },
      _sum: { totalNet: true },
    });

    const snapshot = await prisma.analyticsSnapshot.create({
      data: {
        tenantId,
        period: new Date().toISOString().substring(0, 7), // YYYY-MM
        metrics: {
          employeeCount,
          departmentStats,
          ytdPayroll: payrollTotal._sum.totalNet,
          snapshotDate: new Date(),
        },
      },
    });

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
router.get('/snapshots', requirePermissions('analytics:read'), async (req: AuthRequest, res) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 12;

  const result = await paginate(
    prisma.analyticsSnapshot,
    {
      where: { tenantId: req.user!.tenantId },
      orderBy: { period: 'desc' },
    },
    page,
    limit,
  );

  res.json(result);
});

export default router;
