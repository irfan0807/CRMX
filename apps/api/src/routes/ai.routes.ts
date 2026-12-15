import { Router } from 'express';
import { body, query } from 'express-validator';
import axios from 'axios';
import { Types } from 'mongoose';
import {
  Employee,
  Department,
  SalaryRecord,
  LeaveRequest,
  AttendanceRecord,
  Payslip,
  PerformanceReview,
} from '@super-crm/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { BadRequestError } from '../middleware/errorHandler';
import { config } from '../config';
import { logger } from '../utils/logger';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

// AI Service URL
const AI_SERVICE_URL = config.ai?.serviceUrl || 'http://localhost:8001';

const monthsAgo = (n: number) => new Date(new Date().setMonth(new Date().getMonth() - n));
const yearsAgo = (n: number) => new Date(new Date().setFullYear(new Date().getFullYear() - n));
const LEFT_COMPANY = ['TERMINATED', 'RESIGNED'];

/**
 * @swagger
 * /ai/analyze/hr:
 *   post:
 *     tags: [AI]
 *     summary: Get AI-powered HR insights
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/analyze/hr',
  requirePermissions('analytics:read'),
  validate([
    body('question').notEmpty().trim().withMessage('Question is required'),
    body('context').optional().isArray(),
  ]),
  async (req: AuthRequest, res) => {
    const { question, context } = req.body;
    const tenantId = new Types.ObjectId(req.user!.tenantId);

    try {
      const [
        employeeCount,
        departmentCount,
        salaryAgg,
        turnoverThisYear,
        leaveStats,
        recentAttendance,
      ] = await Promise.all([
        Employee.countDocuments({ tenantId, status: 'ACTIVE', deletedAt: null }),
        Department.countDocuments({ tenantId, isActive: true }),
        SalaryRecord.aggregate([
          { $match: { tenantId, status: 'ACTIVE' } },
          { $group: { _id: null, avg: { $avg: '$basicSalary' } } },
        ]),
        Employee.countDocuments({
          tenantId,
          status: { $in: LEFT_COMPANY },
          terminationDate: { $gte: new Date(new Date().getFullYear(), 0, 1) },
        }),
        LeaveRequest.aggregate([
          { $match: { tenantId } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        AttendanceRecord.countDocuments({
          tenantId,
          date: { $gte: monthsAgo(1) },
          status: 'PRESENT',
        }),
      ]);

      const hrContext = {
        totalEmployees: employeeCount,
        totalDepartments: departmentCount,
        averageSalary: salaryAgg[0]?.avg ?? 0,
        turnoverThisYear,
        leaveStats: leaveStats.map((l) => ({ status: l._id, _count: l.count })),
        recentAttendance,
        ...(context || {}),
      };

      const response = await axios.post(`${AI_SERVICE_URL}/api/analyze`, {
        question,
        context: hrContext,
        domain: 'hr',
        tenantId: req.user!.tenantId,
      }, {
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': req.user!.tenantId,
        },
        timeout: 30000,
      });

      res.json({
        answer: response.data.answer,
        insights: response.data.insights,
        suggestions: response.data.suggestions,
        confidence: response.data.confidence,
        sources: response.data.sources,
      });
    } catch (error) {
      logger.error('AI HR analysis failed:', error);
      throw new BadRequestError('AI analysis temporarily unavailable');
    }
  },
);

/**
 * @swagger
 * /ai/analyze/payroll:
 *   post:
 *     tags: [AI]
 *     summary: Get AI-powered payroll insights
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/analyze/payroll',
  requirePermissions('payroll:read'),
  validate([
    body('question').notEmpty().trim(),
  ]),
  async (req: AuthRequest, res) => {
    const { question } = req.body;
    const tenantId = new Types.ObjectId(req.user!.tenantId);

    try {
      const yearStart = new Date(new Date().getFullYear(), 0, 1);
      const paid = { tenantId, status: { $in: ['APPROVED', 'PAID'] }, payPeriodStart: { $gte: yearStart } };

      const [totals, monthlyTrend] = await Promise.all([
        Payslip.aggregate([
          { $match: paid },
          {
            $group: {
              _id: null,
              gross: { $sum: '$grossSalary' },
              net: { $sum: '$netSalary' },
              deductions: { $sum: '$totalDeductions' },
            },
          },
        ]),
        Payslip.aggregate([
          { $match: paid },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m', date: '$payPeriodStart' } },
              net: { $sum: '$netSalary' },
            },
          },
          { $sort: { _id: 1 } },
        ]),
      ]);

      const payrollContext = {
        totalGrossPayroll: totals[0]?.gross ?? 0,
        totalNetPayroll: totals[0]?.net ?? 0,
        totalDeductions: totals[0]?.deductions ?? 0,
        monthlyTrend,
      };

      const response = await axios.post(`${AI_SERVICE_URL}/api/analyze`, {
        question,
        context: payrollContext,
        domain: 'payroll',
        tenantId: req.user!.tenantId,
      }, {
        timeout: 30000,
      });

      res.json(response.data);
    } catch (error) {
      logger.error('AI payroll analysis failed:', error);
      throw new BadRequestError('AI analysis temporarily unavailable');
    }
  },
);

/**
 * @swagger
 * /ai/analyze/performance:
 *   post:
 *     tags: [AI]
 *     summary: Get AI-powered performance insights
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/analyze/performance',
  requirePermissions('performance:read'),
  validate([
    body('question').notEmpty().trim(),
    body('employeeId').optional().isMongoId(),
    body('departmentId').optional().isMongoId(),
  ]),
  async (req: AuthRequest, res) => {
    const { question, employeeId, departmentId } = req.body;
    const tenantId = new Types.ObjectId(req.user!.tenantId);

    try {
      const where: Record<string, any> = { tenantId };
      if (employeeId) where.employeeId = new Types.ObjectId(employeeId);

      // Restrict to a department by first resolving its employees
      if (departmentId) {
        const deptEmployeeIds = await Employee.find({
          tenantId,
          departmentId: new Types.ObjectId(departmentId),
        }).distinct('_id');
        where.employeeId = { $in: deptEmployeeIds };
      }

      const [performanceReviews, avgRating, goalStats] = await Promise.all([
        PerformanceReview.find(where)
          .sort({ createdAt: -1 })
          .limit(50)
          .select('overallRating status createdAt employeeId')
          .populate({ path: 'employee', select: 'departmentId', populate: { path: 'department', select: 'name' } })
          .lean(),
        PerformanceReview.aggregate([
          { $match: where },
          { $group: { _id: null, avg: { $avg: '$overallRating' } } },
        ]),
        PerformanceReview.aggregate([
          { $match: { tenantId } },
          { $unwind: '$goals' },
          { $group: { _id: '$goals.status', count: { $sum: 1 } } },
        ]),
      ]);

      const performanceContext = {
        reviews: performanceReviews,
        averageRating: avgRating[0]?.avg ?? 0,
        goalStats: goalStats.map((g) => ({ status: g._id, _count: g.count })),
      };

      const response = await axios.post(`${AI_SERVICE_URL}/api/analyze`, {
        question,
        context: performanceContext,
        domain: 'performance',
        tenantId: req.user!.tenantId,
      }, {
        timeout: 30000,
      });

      res.json(response.data);
    } catch (error) {
      logger.error('AI performance analysis failed:', error);
      throw new BadRequestError('AI analysis temporarily unavailable');
    }
  },
);

/**
 * @swagger
 * /ai/predict/attrition:
 *   post:
 *     tags: [AI]
 *     summary: Predict employee attrition risk
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/predict/attrition',
  requirePermissions('analytics:read'),
  async (req: AuthRequest, res) => {
    const tenantId = new Types.ObjectId(req.user!.tenantId);

    try {
      const employees = await Employee.find({ tenantId, status: 'ACTIVE', deletedAt: null })
        .select('firstName lastName hireDate departmentId designationId')
        .populate({ path: 'department', select: 'name' })
        .populate({ path: 'designation', select: 'title' })
        .lean();

      const ids = employees.map((e) => e._id);

      const [salaries, ratings, approvedLeaves] = await Promise.all([
        SalaryRecord.aggregate([
          { $match: { tenantId, status: 'ACTIVE', employeeId: { $in: ids } } },
          { $group: { _id: '$employeeId', basicSalary: { $first: '$basicSalary' } } },
        ]),
        PerformanceReview.aggregate([
          { $match: { tenantId, employeeId: { $in: ids }, overallRating: { $ne: null } } },
          { $sort: { createdAt: -1 } },
          { $group: { _id: '$employeeId', ratings: { $push: '$overallRating' } } },
        ]),
        LeaveRequest.find({ tenantId, employeeId: { $in: ids }, status: 'APPROVED' })
          .select('startDate endDate employeeId')
          .lean(),
      ]);

      const salaryById = new Map(salaries.map((s) => [String(s._id), s.basicSalary]));
      const ratingsById = new Map(ratings.map((r) => [String(r._id), (r.ratings as number[]).slice(0, 3)]));
      const leavesById = new Map<string, typeof approvedLeaves>();
      for (const leave of approvedLeaves) {
        const key = String(leave.employeeId);
        leavesById.set(key, [...(leavesById.get(key) ?? []), leave]);
      }

      const employeeData = employees.map((emp: any) => {
        const id = String(emp._id);
        const recent = ratingsById.get(id) ?? [];
        const leaves = leavesById.get(id) ?? [];
        return {
          id,
          name: `${emp.firstName} ${emp.lastName}`,
          department: emp.department?.name,
          designation: emp.designation?.title,
          tenureMonths: emp.hireDate
            ? Math.floor((Date.now() - new Date(emp.hireDate).getTime()) / (1000 * 60 * 60 * 24 * 30))
            : 0,
          salary: salaryById.get(id) ?? 0,
          avgPerformanceRating: recent.length
            ? recent.reduce((sum, r) => sum + r, 0) / recent.length
            : null,
          leaveDays: leaves.reduce((sum, l) => {
            const days = Math.ceil((new Date(l.endDate).getTime() - new Date(l.startDate).getTime()) / (1000 * 60 * 60 * 24));
            return sum + days;
          }, 0),
        };
      });

      const response = await axios.post(`${AI_SERVICE_URL}/api/predict/attrition`, {
        employees: employeeData,
        tenantId: req.user!.tenantId,
      }, {
        timeout: 60000,
      });

      res.json({
        predictions: response.data.predictions,
        highRiskCount: response.data.highRiskCount,
        factors: response.data.factors,
        recommendations: response.data.recommendations,
      });
    } catch (error) {
      logger.error('AI attrition prediction failed:', error);
      throw new BadRequestError('AI prediction temporarily unavailable');
    }
  },
);

/**
 * @swagger
 * /ai/predict/hiring-needs:
 *   post:
 *     tags: [AI]
 *     summary: Predict future hiring needs
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/predict/hiring-needs',
  requirePermissions('analytics:read'),
  async (req: AuthRequest, res) => {
    const tenantId = new Types.ObjectId(req.user!.tenantId);
    const twoYearsAgo = yearsAgo(2);

    try {
      const byDepartment = (rows: Array<{ _id: any; count: number }>) =>
        rows.map((r) => ({ departmentId: r._id, _count: r.count }));

      const [hiringHistory, turnoverHistory, departmentSizes] = await Promise.all([
        Employee.aggregate([
          { $match: { tenantId, hireDate: { $gte: twoYearsAgo } } },
          { $group: { _id: '$departmentId', count: { $sum: 1 } } },
        ]),
        Employee.aggregate([
          { $match: { tenantId, status: { $in: LEFT_COMPANY }, terminationDate: { $gte: twoYearsAgo } } },
          { $group: { _id: '$departmentId', count: { $sum: 1 } } },
        ]),
        Employee.aggregate([
          { $match: { tenantId, status: 'ACTIVE', deletedAt: null } },
          { $group: { _id: '$departmentId', count: { $sum: 1 } } },
        ]),
      ]);

      // No job requisition model exists yet, so open positions are not known.
      const response = await axios.post(`${AI_SERVICE_URL}/api/predict/hiring`, {
        hiringHistory: byDepartment(hiringHistory),
        turnoverHistory: byDepartment(turnoverHistory),
        departmentSizes: byDepartment(departmentSizes),
        openPositions: null,
        tenantId: req.user!.tenantId,
      }, {
        timeout: 60000,
      });

      res.json(response.data);
    } catch (error) {
      logger.error('AI hiring prediction failed:', error);
      throw new BadRequestError('AI prediction temporarily unavailable');
    }
  },
);

/**
 * @swagger
 * /ai/chat:
 *   post:
 *     tags: [AI]
 *     summary: Chat with AI assistant
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/chat',
  validate([
    body('message').notEmpty().trim().withMessage('Message is required'),
    body('conversationId').optional().isUUID(),
  ]),
  async (req: AuthRequest, res) => {
    const { message, conversationId } = req.body;

    try {
      let employeeContext: any = null;
      if (req.user!.employeeId) {
        employeeContext = await Employee.findById(req.user!.employeeId)
          .select('firstName lastName')
          .populate({ path: 'department', select: 'name' })
          .populate({ path: 'designation', select: 'title' })
          .lean();
      }

      const response = await axios.post(`${AI_SERVICE_URL}/api/chat`, {
        message,
        conversationId,
        userId: req.user!.id,
        tenantId: req.user!.tenantId,
        context: {
          userName: req.user!.email,
          employee: employeeContext,
          permissions: req.user!.role.permissions,
        },
      }, {
        timeout: 30000,
      });

      res.json({
        message: response.data.message,
        conversationId: response.data.conversationId,
        suggestions: response.data.suggestions,
      });
    } catch (error) {
      logger.error('AI chat failed:', error);
      throw new BadRequestError('AI assistant temporarily unavailable');
    }
  },
);

/**
 * @swagger
 * /ai/generate/report:
 *   post:
 *     tags: [AI]
 *     summary: Generate AI-powered report
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/generate/report',
  requirePermissions('analytics:read'),
  validate([
    body('reportType').isIn(['hr_summary', 'payroll_analysis', 'performance_review', 'attendance_analysis', 'custom']),
    body('period').optional().isIn(['monthly', 'quarterly', 'yearly']),
    body('customQuery').optional().isString(),
  ]),
  async (req: AuthRequest, res) => {
    const { reportType, period, customQuery } = req.body;
    const tenantId = new Types.ObjectId(req.user!.tenantId);

    try {
      const now = new Date();
      let startDate: Date;

      switch (period) {
        case 'monthly':
          startDate = new Date(now.getFullYear(), now.getMonth(), 1);
          break;
        case 'quarterly':
          startDate = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
          break;
        case 'yearly':
        default:
          startDate = new Date(now.getFullYear(), 0, 1);
      }

      const reportData: Record<string, any> = {};

      if (reportType === 'hr_summary' || reportType === 'custom') {
        const [employeeStats, departmentStats, newHires] = await Promise.all([
          Employee.aggregate([
            { $match: { tenantId, deletedAt: null } },
            { $group: { _id: '$status', count: { $sum: 1 } } },
          ]),
          Department.aggregate([
            { $match: { tenantId, isActive: true } },
            {
              $lookup: {
                from: 'employees',
                let: { deptId: '$_id' },
                pipeline: [
                  { $match: { $expr: { $and: [{ $eq: ['$departmentId', '$$deptId'] }, { $eq: ['$deletedAt', null] }] } } },
                  { $count: 'count' },
                ],
                as: 'employees',
              },
            },
            {
              $project: {
                _id: 0,
                name: 1,
                employeeCount: { $ifNull: [{ $arrayElemAt: ['$employees.count', 0] }, 0] },
              },
            },
          ]),
          Employee.countDocuments({ tenantId, hireDate: { $gte: startDate } }),
        ]);
        reportData.hr = {
          employeeStats: employeeStats.map((e) => ({ status: e._id, _count: e.count })),
          departmentStats,
          newHires,
        };
      }

      if (reportType === 'payroll_analysis' || reportType === 'custom') {
        const [payrollStats] = await Payslip.aggregate([
          { $match: { tenantId, payPeriodStart: { $gte: startDate }, status: { $in: ['APPROVED', 'PAID'] } } },
          {
            $group: {
              _id: null,
              gross: { $sum: '$grossSalary' },
              net: { $sum: '$netSalary' },
              deductions: { $sum: '$totalDeductions' },
              count: { $sum: 1 },
            },
          },
        ]);
        reportData.payroll = payrollStats ?? { gross: 0, net: 0, deductions: 0, count: 0 };
      }

      if (reportType === 'attendance_analysis' || reportType === 'custom') {
        const attendanceStats = await AttendanceRecord.aggregate([
          { $match: { tenantId, date: { $gte: startDate } } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]);
        reportData.attendance = attendanceStats.map((a) => ({ status: a._id, _count: a.count }));
      }

      const response = await axios.post(`${AI_SERVICE_URL}/api/generate/report`, {
        reportType,
        period,
        data: reportData,
        customQuery,
        tenantId: req.user!.tenantId,
      }, {
        timeout: 60000,
      });

      res.json({
        report: response.data.report,
        summary: response.data.summary,
        insights: response.data.insights,
        charts: response.data.charts,
        generatedAt: new Date(),
      });
    } catch (error) {
      logger.error('AI report generation failed:', error);
      throw new BadRequestError('AI report generation temporarily unavailable');
    }
  },
);

/**
 * @swagger
 * /ai/sentiment/analyze:
 *   post:
 *     tags: [AI]
 *     summary: Analyze employee sentiment from feedback
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/sentiment/analyze',
  requirePermissions('analytics:read'),
  async (req: AuthRequest, res) => {
    try {
      const reviews = await PerformanceReview.find({
        tenantId: req.user!.tenantId,
        createdAt: { $gte: monthsAgo(3) },
      }).select('achievements areasOfImprovement employeeComments managerComments');

      const feedbackTexts: string[] = reviews.flatMap((r) =>
        [r.achievements, r.areasOfImprovement, r.employeeComments, r.managerComments].filter(
          (t): t is string => typeof t === 'string' && t.length > 0,
        ),
      );

      const response = await axios.post(`${AI_SERVICE_URL}/api/sentiment/analyze`, {
        texts: feedbackTexts,
        tenantId: req.user!.tenantId,
      }, {
        timeout: 60000,
      });

      res.json({
        overallSentiment: response.data.overallSentiment,
        sentimentBreakdown: response.data.breakdown,
        topThemes: response.data.themes,
        concerns: response.data.concerns,
        positives: response.data.positives,
        trend: response.data.trend,
      });
    } catch (error) {
      logger.error('AI sentiment analysis failed:', error);
      throw new BadRequestError('AI sentiment analysis temporarily unavailable');
    }
  },
);

export default router;
