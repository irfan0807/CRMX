"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const axios_1 = __importDefault(require("axios"));
const database_1 = require("../config/database");
const validate_1 = require("../middleware/validate");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const config_1 = require("../config");
const logger_1 = require("../utils/logger");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
// AI Service URL
const AI_SERVICE_URL = config_1.config.ai?.serviceUrl || 'http://localhost:8001';
/**
 * @swagger
 * /ai/analyze/hr:
 *   post:
 *     tags: [AI]
 *     summary: Get AI-powered HR insights
 *     security:
 *       - bearerAuth: []
 */
router.post('/analyze/hr', (0, auth_1.requirePermissions)('analytics:read'), (0, validate_1.validate)([
    (0, express_validator_1.body)('question').notEmpty().trim().withMessage('Question is required'),
    (0, express_validator_1.body)('context').optional().isArray(),
]), async (req, res) => {
    const { question, context } = req.body;
    try {
        // Gather HR data for context
        const [employeeCount, departmentCount, avgSalary, turnoverThisYear, leaveStats, attendanceRate,] = await Promise.all([
            database_1.prisma.employee.count({ where: { tenantId: req.user.tenantId, status: 'ACTIVE' } }),
            database_1.prisma.department.count({ where: { tenantId: req.user.tenantId, isActive: true } }),
            database_1.prisma.employee.aggregate({
                where: { tenantId: req.user.tenantId, status: 'ACTIVE' },
                _avg: { basicSalary: true },
            }),
            database_1.prisma.employee.count({
                where: {
                    tenantId: req.user.tenantId,
                    status: 'INACTIVE',
                    endDate: { gte: new Date(new Date().getFullYear(), 0, 1) },
                },
            }),
            database_1.prisma.leave.groupBy({
                by: ['status'],
                where: { tenantId: req.user.tenantId },
                _count: true,
            }),
            database_1.prisma.attendance.aggregate({
                where: {
                    tenantId: req.user.tenantId,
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
        const response = await axios_1.default.post(`${AI_SERVICE_URL}/api/analyze`, {
            question,
            context: hrContext,
            domain: 'hr',
            tenantId: req.user.tenantId,
        }, {
            headers: {
                'Content-Type': 'application/json',
                'X-Tenant-ID': req.user.tenantId,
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
    }
    catch (error) {
        logger_1.logger.error('AI HR analysis failed:', error);
        throw new errorHandler_1.BadRequestError('AI analysis temporarily unavailable');
    }
});
/**
 * @swagger
 * /ai/analyze/payroll:
 *   post:
 *     tags: [AI]
 *     summary: Get AI-powered payroll insights
 *     security:
 *       - bearerAuth: []
 */
router.post('/analyze/payroll', (0, auth_1.requirePermissions)('payroll:read'), (0, validate_1.validate)([
    (0, express_validator_1.body)('question').notEmpty().trim(),
]), async (req, res) => {
    const { question } = req.body;
    try {
        // Gather payroll data
        const currentYear = new Date().getFullYear();
        const [totalPayroll, payrollByMonth, taxSummary, bonusSummary,] = await Promise.all([
            database_1.prisma.payrollRun.aggregate({
                where: {
                    tenantId: req.user.tenantId,
                    status: 'PROCESSED',
                    periodStart: { gte: new Date(currentYear, 0, 1) },
                },
                _sum: { totalGross: true, totalNet: true, totalDeductions: true },
            }),
            database_1.prisma.payrollRun.groupBy({
                by: ['periodStart'],
                where: {
                    tenantId: req.user.tenantId,
                    status: 'PROCESSED',
                    periodStart: { gte: new Date(currentYear, 0, 1) },
                },
                _sum: { totalNet: true },
            }),
            database_1.prisma.payslip.aggregate({
                where: {
                    tenantId: req.user.tenantId,
                    status: 'PAID',
                },
                _sum: { tax: true },
            }),
            database_1.prisma.payslip.aggregate({
                where: { tenantId: req.user.tenantId },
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
        const response = await axios_1.default.post(`${AI_SERVICE_URL}/api/analyze`, {
            question,
            context: payrollContext,
            domain: 'payroll',
            tenantId: req.user.tenantId,
        }, {
            timeout: 30000,
        });
        res.json(response.data);
    }
    catch (error) {
        logger_1.logger.error('AI payroll analysis failed:', error);
        throw new errorHandler_1.BadRequestError('AI analysis temporarily unavailable');
    }
});
/**
 * @swagger
 * /ai/analyze/performance:
 *   post:
 *     tags: [AI]
 *     summary: Get AI-powered performance insights
 *     security:
 *       - bearerAuth: []
 */
router.post('/analyze/performance', (0, auth_1.requirePermissions)('performance:read'), (0, validate_1.validate)([
    (0, express_validator_1.body)('question').notEmpty().trim(),
    (0, express_validator_1.body)('employeeId').optional().isUUID(),
    (0, express_validator_1.body)('departmentId').optional().isUUID(),
]), async (req, res) => {
    const { question, employeeId, departmentId } = req.body;
    try {
        const whereClause = { tenantId: req.user.tenantId };
        if (employeeId)
            whereClause.employeeId = employeeId;
        if (departmentId) {
            whereClause.employee = { departmentId };
        }
        const [performanceReviews, avgRating, goalsCompletion,] = await Promise.all([
            database_1.prisma.performanceReview.findMany({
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
            database_1.prisma.performanceReview.aggregate({
                where: whereClause,
                _avg: { overallRating: true },
            }),
            database_1.prisma.goal.groupBy({
                by: ['status'],
                where: { tenantId: req.user.tenantId },
                _count: true,
            }),
        ]);
        const performanceContext = {
            reviews: performanceReviews,
            averageRating: avgRating._avg.overallRating?.toNumber() || 0,
            goalStats: goalsCompletion,
        };
        const response = await axios_1.default.post(`${AI_SERVICE_URL}/api/analyze`, {
            question,
            context: performanceContext,
            domain: 'performance',
            tenantId: req.user.tenantId,
        }, {
            timeout: 30000,
        });
        res.json(response.data);
    }
    catch (error) {
        logger_1.logger.error('AI performance analysis failed:', error);
        throw new errorHandler_1.BadRequestError('AI analysis temporarily unavailable');
    }
});
/**
 * @swagger
 * /ai/predict/attrition:
 *   post:
 *     tags: [AI]
 *     summary: Predict employee attrition risk
 *     security:
 *       - bearerAuth: []
 */
router.post('/predict/attrition', (0, auth_1.requirePermissions)('analytics:read'), async (req, res) => {
    try {
        // Gather employee data for prediction
        const employees = await database_1.prisma.employee.findMany({
            where: {
                tenantId: req.user.tenantId,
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
        const employeeData = employees.map((emp) => ({
            id: emp.id,
            name: `${emp.firstName} ${emp.lastName}`,
            department: emp.department?.name,
            designation: emp.designation?.title,
            tenureMonths: emp.hireDate
                ? Math.floor((Date.now() - new Date(emp.hireDate).getTime()) / (1000 * 60 * 60 * 24 * 30))
                : 0,
            salary: emp.basicSalary?.toNumber() || 0,
            avgPerformanceRating: emp.performanceReviews.length > 0
                ? emp.performanceReviews.reduce((sum, r) => sum + (r.overallRating?.toNumber() || 0), 0) / emp.performanceReviews.length
                : null,
            leaveDays: emp.leaves.reduce((sum, l) => {
                const days = Math.ceil((new Date(l.endDate).getTime() - new Date(l.startDate).getTime()) / (1000 * 60 * 60 * 24));
                return sum + days;
            }, 0),
        }));
        const response = await axios_1.default.post(`${AI_SERVICE_URL}/api/predict/attrition`, {
            employees: employeeData,
            tenantId: req.user.tenantId,
        }, {
            timeout: 60000,
        });
        res.json({
            predictions: response.data.predictions,
            highRiskCount: response.data.highRiskCount,
            factors: response.data.factors,
            recommendations: response.data.recommendations,
        });
    }
    catch (error) {
        logger_1.logger.error('AI attrition prediction failed:', error);
        throw new errorHandler_1.BadRequestError('AI prediction temporarily unavailable');
    }
});
/**
 * @swagger
 * /ai/predict/hiring-needs:
 *   post:
 *     tags: [AI]
 *     summary: Predict future hiring needs
 *     security:
 *       - bearerAuth: []
 */
router.post('/predict/hiring-needs', (0, auth_1.requirePermissions)('analytics:read'), async (req, res) => {
    try {
        // Gather historical hiring and turnover data
        const [hiringHistory, turnoverHistory, departmentSizes, openPositions,] = await Promise.all([
            database_1.prisma.employee.groupBy({
                by: ['departmentId'],
                where: {
                    tenantId: req.user.tenantId,
                    hireDate: { gte: new Date(new Date().setFullYear(new Date().getFullYear() - 2)) },
                },
                _count: true,
            }),
            database_1.prisma.employee.groupBy({
                by: ['departmentId'],
                where: {
                    tenantId: req.user.tenantId,
                    status: 'INACTIVE',
                    endDate: { gte: new Date(new Date().setFullYear(new Date().getFullYear() - 2)) },
                },
                _count: true,
            }),
            database_1.prisma.employee.groupBy({
                by: ['departmentId'],
                where: { tenantId: req.user.tenantId, status: 'ACTIVE' },
                _count: true,
            }),
            database_1.prisma.job.count({
                where: { tenantId: req.user.tenantId, status: 'OPEN' },
            }),
        ]);
        const response = await axios_1.default.post(`${AI_SERVICE_URL}/api/predict/hiring`, {
            hiringHistory,
            turnoverHistory,
            departmentSizes,
            openPositions,
            tenantId: req.user.tenantId,
        }, {
            timeout: 60000,
        });
        res.json(response.data);
    }
    catch (error) {
        logger_1.logger.error('AI hiring prediction failed:', error);
        throw new errorHandler_1.BadRequestError('AI prediction temporarily unavailable');
    }
});
/**
 * @swagger
 * /ai/chat:
 *   post:
 *     tags: [AI]
 *     summary: Chat with AI assistant
 *     security:
 *       - bearerAuth: []
 */
router.post('/chat', (0, validate_1.validate)([
    (0, express_validator_1.body)('message').notEmpty().trim().withMessage('Message is required'),
    (0, express_validator_1.body)('conversationId').optional().isUUID(),
]), async (req, res) => {
    const { message, conversationId } = req.body;
    try {
        // Get user's employee data for context
        let employeeContext = null;
        if (req.user.employeeId) {
            const employee = await database_1.prisma.employee.findUnique({
                where: { id: req.user.employeeId },
                select: {
                    firstName: true,
                    lastName: true,
                    department: { select: { name: true } },
                    designation: { select: { title: true } },
                },
            });
            employeeContext = employee;
        }
        const response = await axios_1.default.post(`${AI_SERVICE_URL}/api/chat`, {
            message,
            conversationId,
            userId: req.user.id,
            tenantId: req.user.tenantId,
            context: {
                userName: req.user.email,
                employee: employeeContext,
                permissions: req.user.role.permissions,
            },
        }, {
            timeout: 30000,
        });
        res.json({
            message: response.data.message,
            conversationId: response.data.conversationId,
            suggestions: response.data.suggestions,
        });
    }
    catch (error) {
        logger_1.logger.error('AI chat failed:', error);
        throw new errorHandler_1.BadRequestError('AI assistant temporarily unavailable');
    }
});
/**
 * @swagger
 * /ai/generate/report:
 *   post:
 *     tags: [AI]
 *     summary: Generate AI-powered report
 *     security:
 *       - bearerAuth: []
 */
router.post('/generate/report', (0, auth_1.requirePermissions)('analytics:read'), (0, validate_1.validate)([
    (0, express_validator_1.body)('reportType').isIn(['hr_summary', 'payroll_analysis', 'performance_review', 'attendance_analysis', 'custom']),
    (0, express_validator_1.body)('period').optional().isIn(['monthly', 'quarterly', 'yearly']),
    (0, express_validator_1.body)('customQuery').optional().isString(),
]), async (req, res) => {
    const { reportType, period, customQuery } = req.body;
    try {
        // Gather data based on report type
        const now = new Date();
        let startDate;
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
        let reportData = {};
        if (reportType === 'hr_summary' || reportType === 'custom') {
            const [employeeStats, departmentStats, hireStats] = await Promise.all([
                database_1.prisma.employee.groupBy({
                    by: ['status'],
                    where: { tenantId: req.user.tenantId },
                    _count: true,
                }),
                database_1.prisma.department.findMany({
                    where: { tenantId: req.user.tenantId, isActive: true },
                    select: {
                        name: true,
                        _count: { select: { employees: true } },
                    },
                }),
                database_1.prisma.employee.count({
                    where: {
                        tenantId: req.user.tenantId,
                        hireDate: { gte: startDate },
                    },
                }),
            ]);
            reportData.hr = { employeeStats, departmentStats, newHires: hireStats };
        }
        if (reportType === 'payroll_analysis' || reportType === 'custom') {
            const payrollStats = await database_1.prisma.payrollRun.aggregate({
                where: {
                    tenantId: req.user.tenantId,
                    periodStart: { gte: startDate },
                    status: 'PROCESSED',
                },
                _sum: { totalGross: true, totalNet: true, totalDeductions: true },
                _count: true,
            });
            reportData.payroll = payrollStats;
        }
        if (reportType === 'attendance_analysis' || reportType === 'custom') {
            const attendanceStats = await database_1.prisma.attendance.groupBy({
                by: ['status'],
                where: {
                    tenantId: req.user.tenantId,
                    date: { gte: startDate },
                },
                _count: true,
            });
            reportData.attendance = attendanceStats;
        }
        const response = await axios_1.default.post(`${AI_SERVICE_URL}/api/generate/report`, {
            reportType,
            period,
            data: reportData,
            customQuery,
            tenantId: req.user.tenantId,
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
    }
    catch (error) {
        logger_1.logger.error('AI report generation failed:', error);
        throw new errorHandler_1.BadRequestError('AI report generation temporarily unavailable');
    }
});
/**
 * @swagger
 * /ai/sentiment/analyze:
 *   post:
 *     tags: [AI]
 *     summary: Analyze employee sentiment from feedback
 *     security:
 *       - bearerAuth: []
 */
router.post('/sentiment/analyze', (0, auth_1.requirePermissions)('analytics:read'), async (req, res) => {
    try {
        // Get recent feedback and comments
        const [performanceFeedback, announcements,] = await Promise.all([
            database_1.prisma.performanceReview.findMany({
                where: {
                    tenantId: req.user.tenantId,
                    createdAt: { gte: new Date(new Date().setMonth(new Date().getMonth() - 3)) },
                },
                select: {
                    strengths: true,
                    improvements: true,
                    employeeSelfReview: true,
                },
            }),
            database_1.prisma.announcement.findMany({
                where: {
                    tenantId: req.user.tenantId,
                    createdAt: { gte: new Date(new Date().setMonth(new Date().getMonth() - 3)) },
                },
                select: {
                    comments: true,
                },
            }),
        ]);
        const feedbackTexts = [
            ...performanceFeedback.flatMap((pf) => [pf.strengths, pf.improvements, pf.employeeSelfReview].filter(Boolean)),
            ...announcements.flatMap((a) => a.comments?.map((c) => c.text) || []),
        ];
        const response = await axios_1.default.post(`${AI_SERVICE_URL}/api/sentiment/analyze`, {
            texts: feedbackTexts,
            tenantId: req.user.tenantId,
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
    }
    catch (error) {
        logger_1.logger.error('AI sentiment analysis failed:', error);
        throw new errorHandler_1.BadRequestError('AI sentiment analysis temporarily unavailable');
    }
});
exports.default = router;
//# sourceMappingURL=ai.routes.js.map