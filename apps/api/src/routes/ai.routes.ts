import { Router } from 'express';
import { body, query } from 'express-validator';
import axios from 'axios';
import { prisma } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { BadRequestError } from '../middleware/errorHandler';
import { config } from '../config';
import { logger } from '../utils/logger';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

// AI Service URL
const AI_SERVICE_URL = config.ai?.serviceUrl || 'http://localhost:8001';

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

    try {
      // Gather HR data for context
      const [
        employeeCount,
        departmentCount,
        avgSalary,
        turnoverThisYear,
        leaveStats,
        attendanceRate,
      ] = await Promise.all([
        prisma.employee.count({ where: { tenantId: req.user!.tenantId, status: 'ACTIVE' } }),
        prisma.department.count({ where: { tenantId: req.user!.tenantId, isActive: true } }),
        prisma.employee.aggregate({
          where: { tenantId: req.user!.tenantId, status: 'ACTIVE' },
          _avg: { basicSalary: true },
        }),
        prisma.employee.count({
          where: {
            tenantId: req.user!.tenantId,
            status: 'INACTIVE',
            endDate: { gte: new Date(new Date().getFullYear(), 0, 1) },
          },
        }),
        prisma.leave.groupBy({
          by: ['status'],
          where: { tenantId: req.user!.tenantId },
          _count: true,
        }),
        prisma.attendance.aggregate({
          where: {
            tenantId: req.user!.tenantId,
            date: { gte: new Date(new Date().setMonth(new Date().getMonth() - 1)) },
            status: 'PRESENT',
          },
          _count: true,
        }),
      ]);

      const hrContext = {
        totalEmployees: employeeCount,
        totalDepartments: departmentCount,
        averageSalary: avgSalary._avg.basicSalary?.toNumber() || 0,
        turnoverThisYear,
        leaveStats,
        recentAttendance: attendanceRate._count,
        ...(context || {}),
      };

      // Call AI service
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

    try {
      // Gather payroll data
      const currentYear = new Date().getFullYear();
      const [
        totalPayroll,
        payrollByMonth,
        taxSummary,
        bonusSummary,
      ] = await Promise.all([
        prisma.payrollRun.aggregate({
          where: {
            tenantId: req.user!.tenantId,
            status: 'PROCESSED',
            periodStart: { gte: new Date(currentYear, 0, 1) },
          },
          _sum: { totalGross: true, totalNet: true, totalDeductions: true },
        }),
        prisma.payrollRun.groupBy({
          by: ['periodStart'],
          where: {
            tenantId: req.user!.tenantId,
            status: 'PROCESSED',
            periodStart: { gte: new Date(currentYear, 0, 1) },
          },
          _sum: { totalNet: true },
        }),
        prisma.payslip.aggregate({
          where: {
            tenantId: req.user!.tenantId,
            status: 'PAID',
          },
          _sum: { tax: true },
        }),
        prisma.payslip.aggregate({
          where: { tenantId: req.user!.tenantId },
          _sum: { bonus: true },
        }),
      ]);

      const payrollContext = {
        totalGrossPayroll: totalPayroll._sum.totalGross?.toNumber() || 0,
        totalNetPayroll: totalPayroll._sum.totalNet?.toNumber() || 0,
        totalDeductions: totalPayroll._sum.totalDeductions?.toNumber() || 0,
        monthlyTrend: payrollByMonth,
        totalTaxPaid: taxSummary._sum.tax?.toNumber() || 0,
        totalBonusesPaid: bonusSummary._sum.bonus?.toNumber() || 0,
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
    body('employeeId').optional().isUUID(),
    body('departmentId').optional().isUUID(),
  ]),
  async (req: AuthRequest, res) => {
    const { question, employeeId, departmentId } = req.body;

    try {
      const whereClause: any = { tenantId: req.user!.tenantId };
      if (employeeId) whereClause.employeeId = employeeId;
      if (departmentId) {
        whereClause.employee = { departmentId };
      }

      const [
        performanceReviews,
        avgRating,
        goalsCompletion,
      ] = await Promise.all([
        prisma.performanceReview.findMany({
          where: whereClause,
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            overallRating: true,
            status: true,
            createdAt: true,
            employee: {
              select: {
                department: { select: { name: true } },
              },
            },
          },
        }),
        prisma.performanceReview.aggregate({
          where: whereClause,
          _avg: { overallRating: true },
        }),
        prisma.goal.groupBy({
          by: ['status'],
          where: { tenantId: req.user!.tenantId },
          _count: true,
        }),
      ]);

      const performanceContext = {
        reviews: performanceReviews,
        averageRating: avgRating._avg.overallRating?.toNumber() || 0,
        goalStats: goalsCompletion,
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
    try {
      // Gather employee data for prediction
      const employees = await prisma.employee.findMany({
        where: {
          tenantId: req.user!.tenantId,
          status: 'ACTIVE',
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          hireDate: true,
          basicSalary: true,
          department: { select: { name: true } },
          designation: { select: { title: true } },
          performanceReviews: {
            orderBy: { createdAt: 'desc' },
            take: 3,
            select: { overallRating: true },
          },
          leaves: {
            where: { status: 'APPROVED' },
            select: { startDate: true, endDate: true },
          },
        },
      });

      // Calculate tenure and other metrics
      const employeeData = employees.map((emp: typeof employees[0]) => ({
        id: emp.id,
        name: `${emp.firstName} ${emp.lastName}`,
        department: emp.department?.name,
        designation: emp.designation?.title,
        tenureMonths: emp.hireDate
          ? Math.floor((Date.now() - new Date(emp.hireDate).getTime()) / (1000 * 60 * 60 * 24 * 30))
          : 0,
        salary: emp.basicSalary?.toNumber() || 0,
        avgPerformanceRating: emp.performanceReviews.length > 0
          ? emp.performanceReviews.reduce((sum: number, r: typeof emp.performanceReviews[0]) => sum + (r.overallRating?.toNumber() || 0), 0) / emp.performanceReviews.length
          : null,
        leaveDays: emp.leaves.reduce((sum: number, l: typeof emp.leaves[0]) => {
          const days = Math.ceil((new Date(l.endDate).getTime() - new Date(l.startDate).getTime()) / (1000 * 60 * 60 * 24));
          return sum + days;
        }, 0),
      }));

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
    try {
      // Gather historical hiring and turnover data
      const [
        hiringHistory,
        turnoverHistory,
        departmentSizes,
        openPositions,
      ] = await Promise.all([
        prisma.employee.groupBy({
          by: ['departmentId'],
          where: {
            tenantId: req.user!.tenantId,
            hireDate: { gte: new Date(new Date().setFullYear(new Date().getFullYear() - 2)) },
          },
          _count: true,
        }),
        prisma.employee.groupBy({
          by: ['departmentId'],
          where: {
            tenantId: req.user!.tenantId,
            status: 'INACTIVE',
            endDate: { gte: new Date(new Date().setFullYear(new Date().getFullYear() - 2)) },
          },
          _count: true,
        }),
        prisma.employee.groupBy({
          by: ['departmentId'],
          where: { tenantId: req.user!.tenantId, status: 'ACTIVE' },
          _count: true,
        }),
        prisma.job.count({
          where: { tenantId: req.user!.tenantId, status: 'OPEN' },
        }),
      ]);

      const response = await axios.post(`${AI_SERVICE_URL}/api/predict/hiring`, {
        hiringHistory,
        turnoverHistory,
        departmentSizes,
        openPositions,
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
      // Get user's employee data for context
      let employeeContext = null;
      if (req.user!.employeeId) {
        const employee = await prisma.employee.findUnique({
          where: { id: req.user!.employeeId },
          select: {
            firstName: true,
            lastName: true,
            department: { select: { name: true } },
            designation: { select: { title: true } },
          },
        });
        employeeContext = employee;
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

    try {
      // Gather data based on report type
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

      let reportData: any = {};

      if (reportType === 'hr_summary' || reportType === 'custom') {
        const [employeeStats, departmentStats, hireStats] = await Promise.all([
          prisma.employee.groupBy({
            by: ['status'],
            where: { tenantId: req.user!.tenantId },
            _count: true,
          }),
          prisma.department.findMany({
            where: { tenantId: req.user!.tenantId, isActive: true },
            select: {
              name: true,
              _count: { select: { employees: true } },
            },
          }),
          prisma.employee.count({
            where: {
              tenantId: req.user!.tenantId,
              hireDate: { gte: startDate },
            },
          }),
        ]);
        reportData.hr = { employeeStats, departmentStats, newHires: hireStats };
      }

      if (reportType === 'payroll_analysis' || reportType === 'custom') {
        const payrollStats = await prisma.payrollRun.aggregate({
          where: {
            tenantId: req.user!.tenantId,
            periodStart: { gte: startDate },
            status: 'PROCESSED',
          },
          _sum: { totalGross: true, totalNet: true, totalDeductions: true },
          _count: true,
        });
        reportData.payroll = payrollStats;
      }

      if (reportType === 'attendance_analysis' || reportType === 'custom') {
        const attendanceStats = await prisma.attendance.groupBy({
          by: ['status'],
          where: {
            tenantId: req.user!.tenantId,
            date: { gte: startDate },
          },
          _count: true,
        });
        reportData.attendance = attendanceStats;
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
      // Get recent feedback and comments
      const [
        performanceFeedback,
        announcements,
      ] = await Promise.all([
        prisma.performanceReview.findMany({
          where: {
            tenantId: req.user!.tenantId,
            createdAt: { gte: new Date(new Date().setMonth(new Date().getMonth() - 3)) },
          },
          select: {
            strengths: true,
            improvements: true,
            employeeSelfReview: true,
          },
        }),
        prisma.announcement.findMany({
          where: {
            tenantId: req.user!.tenantId,
            createdAt: { gte: new Date(new Date().setMonth(new Date().getMonth() - 3)) },
          },
          select: {
            comments: true,
          },
        }),
      ]);

      const feedbackTexts: string[] = [
        ...performanceFeedback.flatMap((pf: typeof performanceFeedback[0]) => [pf.strengths, pf.improvements, pf.employeeSelfReview].filter(Boolean) as string[]),
        ...announcements.flatMap((a: typeof announcements[0]) => (a.comments as any[])?.map((c: any) => c.text as string) || []),
      ];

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
