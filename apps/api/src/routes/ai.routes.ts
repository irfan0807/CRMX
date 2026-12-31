import { Router } from 'express';
import { body } from 'express-validator';
import axios from 'axios';
import { randomUUID } from 'crypto';
import { Types } from 'mongoose';
import {
  Employee,
  Department,
  SalaryRecord,
  LeaveRequest,
  AttendanceRecord,
  Payslip,
  PerformanceReview,
  LeaveBalance,
} from '@super-crm/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest, hasPermission, hasFullAccess } from '../middleware/auth';
import { BadRequestError } from '../middleware/errorHandler';
import { config } from '../config';
import { logger } from '../utils/logger';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

// AI Service URL
const AI_SERVICE_URL = config.ai?.serviceUrl || 'http://localhost:8000';
// Every call to the AI service carries the shared key, so nothing else can query company data there.
const aiHttp = axios.create({ headers: config.ai?.serviceKey ? { 'X-Internal-Key': config.ai.serviceKey } : {} });

/**
 * Ask the AI service a question. It answers from the tenant's own data, plus any
 * context we computed here (sent in the body).
 */
async function askAi(question: string, tenantId: string, context?: unknown, timeout = 30000, scopes?: string[]) {
  const params: Record<string, string> = { question, tenant_id: tenantId };
  if (scopes) params.scopes = scopes.join(',');
  const response = await aiHttp.post(
    `${AI_SERVICE_URL}/api/insights/ask`,
    context === undefined ? {} : { context },
    { params, timeout },
  );
  return response.data as { answer: string; category?: string; data_sources?: string[]; withheld?: string[] };
}

/** Company-wide data areas this person may get answers about in the chat. */
function chatScopes(req: AuthRequest): string[] {
  const scopes: string[] = [];
  const analytics = hasPermission(req, 'analytics:read');
  if (analytics || hasFullAccess(req, 'employees')) scopes.push('employees');
  if (analytics || hasFullAccess(req, 'attendance')) scopes.push('attendance');
  if (hasPermission(req, 'payroll:read')) scopes.push('payroll');
  return scopes;
}

/** Turn whatever the LLM returned (a list, an object of lists, or text) into a list of strings. */
function toStringList(value: unknown): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.map((v) => (typeof v === 'string' ? v : JSON.stringify(v)));
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return toStringList(obj.insights ?? obj.recommendations ?? obj.factors);
  }
  return [String(value)];
}

const analysisResponse = (ai: { answer: string; data_sources?: string[] }) => ({
  answer: ai.answer,
  insights: [] as string[],
  suggestions: [] as string[],
  sources: ai.data_sources ?? [],
});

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

      res.json(analysisResponse(await askAi(question, req.user!.tenantId, { domain: 'hr', ...hrContext })));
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

      res.json(analysisResponse(await askAi(question, req.user!.tenantId, { domain: 'payroll', ...payrollContext })));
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
  // reads reviews across the company, so it needs more than access to one's own team
  requirePermissions('performance:manage', 'performance:read-all', 'analytics:read'),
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

      res.json(analysisResponse(await askAi(question, req.user!.tenantId, { domain: 'performance', ...performanceContext })));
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
    try {
      // The AI service scores attrition risk for the organization as a whole; it does not
      // score individual employees yet, so the per-employee list stays empty.
      const response = await aiHttp.post(`${AI_SERVICE_URL}/api/predict/attrition`, {}, {
        params: { tenant_id: req.user!.tenantId },
        timeout: 60000,
      });
      const data = response.data || {};
      const factors = (data.risk_factors || []).map((f: any) =>
        typeof f === 'string' ? f : [f.factor, f.value ? `(${f.value})` : ''].filter(Boolean).join(' '),
      );

      res.json({
        riskScore: data.risk_score,
        riskLevel: data.risk_level,
        predictions: [],
        highRiskCount: 0,
        factors,
        recommendations: [...toStringList(data.recommendations), ...toStringList(data.analysis?.recommendations)],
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

      const response = await aiHttp.post(`${AI_SERVICE_URL}/api/predict/headcount`, {}, {
        params: { tenant_id: req.user!.tenantId },
        timeout: 60000,
      });

      // No job requisition model exists yet, so open positions are not known.
      res.json({
        ...response.data,
        hiringHistory: byDepartment(hiringHistory),
        turnoverHistory: byDepartment(turnoverHistory),
        departmentSizes: byDepartment(departmentSizes),
        openPositions: null,
      });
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
      let myLeaveBalances: any[] = [];
      if (req.user!.employeeId) {
        employeeContext = await Employee.findOne({ _id: req.user!.employeeId, tenantId: req.user!.tenantId })
          .select('firstName lastName')
          .populate({ path: 'department', select: 'name' })
          .populate({ path: 'designation', select: 'title' })
          .lean();
        const balances: any[] = await LeaveBalance.find({
          tenantId: req.user!.tenantId, employeeId: req.user!.employeeId, year: new Date().getFullYear(),
        }).populate({ path: 'leaveTypeId', select: 'name code' }).lean();
        myLeaveBalances = balances.map((b) => ({
          leaveType: b.leaveTypeId?.name,
          remaining: Number(b.allocated || 0) + Number(b.carryForward || 0) - Number(b.used || 0) - Number(b.pending || 0),
          used: b.used, pending: b.pending,
        }));
      }

      // The chat answers about company-wide data only within this person's permissions;
      // the AI service doesn't read the rest.
      const scopes = chatScopes(req);
      const ai = await askAi(message, req.user!.tenantId, {
        userName: req.user!.email,
        employee: employeeContext,
        myLeaveBalances,
      }, 30000, scopes);

      res.json({
        message: ai.answer,
        conversationId: conversationId || randomUUID(),
        suggestions: [],
        sources: ai.data_sources ?? [],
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

      const response = await aiHttp.post(`${AI_SERVICE_URL}/api/insights/generate`, {
        data: reportData,
        context: `${reportType.replace(/_/g, ' ')} report for the ${period || 'yearly'} period${customQuery ? `: ${customQuery}` : ''}`,
      }, {
        timeout: 60000,
      });
      const insights: string[] = (response.data.insights || []).map((i: any) => i.description || i.title);

      res.json({
        report: reportData,
        summary: insights[0] ?? 'No notable findings for this period.',
        insights,
        charts: [],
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

      if (feedbackTexts.length === 0) {
        res.json({
          overallSentiment: 'neutral',
          sentimentBreakdown: { positive: 0, neutral: 0, negative: 0 },
          topThemes: [],
          concerns: [],
          positives: [],
          trend: null,
        });
        return;
      }

      const response = await aiHttp.post(`${AI_SERVICE_URL}/api/insights/generate`, {
        data: feedbackTexts,
        context: 'Employee sentiment in performance review feedback from the last 3 months',
        category: 'performance',
      }, {
        timeout: 60000,
      });
      const insights: Array<{ description: string; impact?: string }> = response.data.insights || [];
      const concerns = insights.filter((i) => i.impact === 'high').map((i) => i.description);
      const positives = insights.filter((i) => i.impact !== 'high').map((i) => i.description);

      res.json({
        overallSentiment: concerns.length > positives.length ? 'negative' : positives.length ? 'positive' : 'neutral',
        sentimentBreakdown: { positive: positives.length, neutral: 0, negative: concerns.length },
        topThemes: insights.slice(0, 5).map((i) => i.description),
        concerns,
        positives,
        trend: null,
      });
    } catch (error) {
      logger.error('AI sentiment analysis failed:', error);
      throw new BadRequestError('AI sentiment analysis temporarily unavailable');
    }
  },
);

export default router;
