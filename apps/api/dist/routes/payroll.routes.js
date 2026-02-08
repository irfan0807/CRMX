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
const library_1 = require("@prisma/client/runtime/library");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
// ============ Payroll Config ============
/**
 * @swagger
 * /payroll/config:
 *   get:
 *     tags: [Payroll]
 *     summary: Get payroll configuration
 *     security:
 *       - bearerAuth: []
 */
router.get('/config', (0, auth_1.requirePermissions)('payroll:read'), async (req, res) => {
    let config = await database_1.prisma.payrollConfig.findFirst({
        where: { tenantId: req.user.tenantId },
    });
    if (!config) {
        // Create default config
        config = await database_1.prisma.payrollConfig.create({
            data: {
                tenantId: req.user.tenantId,
                payFrequency: 'MONTHLY',
                payDay: 25,
                currency: 'USD',
                overtimeMultiplier: new library_1.Decimal(1.5),
                workingDaysPerWeek: 5,
                workingHoursPerDay: new library_1.Decimal(8),
                autoCalculateOT: true,
                includeBonusInTax: true,
                roundingSetting: 'NEAREST',
                effectiveFrom: new Date(),
            },
        });
    }
    res.json(config);
});
/**
 * @swagger
 * /payroll/config:
 *   put:
 *     tags: [Payroll]
 *     summary: Update payroll configuration
 *     security:
 *       - bearerAuth: []
 */
router.put('/config', (0, auth_1.requirePermissions)('payroll:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('payFrequency').optional().isIn(['WEEKLY', 'BIWEEKLY', 'SEMI_MONTHLY', 'MONTHLY']),
    (0, express_validator_1.body)('payDay').optional().isInt({ min: 1, max: 31 }),
]), async (req, res) => {
    const existing = await database_1.prisma.payrollConfig.findFirst({
        where: { tenantId: req.user.tenantId },
    });
    if (!existing) {
        throw new errorHandler_1.NotFoundError('Payroll config not found');
    }
    const config = await database_1.prisma.payrollConfig.update({
        where: { id: existing.id },
        data: {
            ...req.body,
            updatedAt: new Date(),
        },
    });
    res.json(config);
});
// ============ Tax Rules ============
/**
 * @swagger
 * /payroll/tax-rules:
 *   get:
 *     tags: [Payroll]
 *     summary: List tax rules
 *     security:
 *       - bearerAuth: []
 */
router.get('/tax-rules', (0, auth_1.requirePermissions)('payroll:read'), async (req, res) => {
    const taxRules = await database_1.prisma.taxRule.findMany({
        where: {
            tenantId: req.user.tenantId,
            isActive: true,
        },
        orderBy: { minIncome: 'asc' },
    });
    res.json(taxRules);
});
/**
 * @swagger
 * /payroll/tax-rules:
 *   post:
 *     tags: [Payroll]
 *     summary: Create tax rule
 *     security:
 *       - bearerAuth: []
 */
router.post('/tax-rules', (0, auth_1.requirePermissions)('payroll:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('name').notEmpty().trim(),
    (0, express_validator_1.body)('type').isIn(['INCOME_TAX', 'SOCIAL_SECURITY', 'INSURANCE', 'OTHER']),
    (0, express_validator_1.body)('rate').isFloat({ min: 0, max: 100 }),
]), async (req, res) => {
    const taxRule = await database_1.prisma.taxRule.create({
        data: {
            tenantId: req.user.tenantId,
            ...req.body,
            isActive: true,
        },
    });
    res.status(201).json(taxRule);
});
// ============ Salary Records ============
/**
 * @swagger
 * /payroll/salary-records:
 *   get:
 *     tags: [Payroll]
 *     summary: List salary records
 *     security:
 *       - bearerAuth: []
 */
router.get('/salary-records', (0, auth_1.requirePermissions)('payroll:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const { employeeId, status } = req.query;
    const where = {
        tenantId: req.user.tenantId,
    };
    if (employeeId)
        where.employeeId = employeeId;
    if (status)
        where.status = status;
    const result = await (0, database_1.paginate)(database_1.prisma.salaryRecord, {
        where,
        orderBy: { effectiveFrom: 'desc' },
        include: {
            employee: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    employeeNumber: true,
                    department: { select: { name: true } },
                    designation: { select: { title: true } },
                },
            },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /payroll/salary-records:
 *   post:
 *     tags: [Payroll]
 *     summary: Create salary record
 *     security:
 *       - bearerAuth: []
 */
router.post('/salary-records', (0, auth_1.requirePermissions)('payroll:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('employeeId').notEmpty(),
    (0, express_validator_1.body)('basicSalary').isFloat({ min: 0 }),
    (0, express_validator_1.body)('effectiveFrom').isISO8601(),
]), async (req, res) => {
    const { employeeId, basicSalary, allowances, deductions, effectiveFrom, effectiveTo, reason, } = req.body;
    // Verify employee exists
    const employee = await database_1.prisma.employee.findFirst({
        where: { id: employeeId, tenantId: req.user.tenantId },
    });
    if (!employee) {
        throw new errorHandler_1.NotFoundError('Employee not found');
    }
    // End previous active salary record
    await database_1.prisma.salaryRecord.updateMany({
        where: {
            employeeId,
            status: 'ACTIVE',
            effectiveTo: null,
        },
        data: {
            effectiveTo: (0, dayjs_1.default)(effectiveFrom).subtract(1, 'day').toDate(),
            status: 'SUPERSEDED',
        },
    });
    const totalAllowances = allowances
        ? Object.values(allowances).reduce((a, b) => a + b, 0)
        : 0;
    const totalDeductions = deductions
        ? Object.values(deductions).reduce((a, b) => a + b, 0)
        : 0;
    const grossSalary = basicSalary + totalAllowances;
    const salaryRecord = await database_1.prisma.salaryRecord.create({
        data: {
            tenantId: req.user.tenantId,
            employeeId,
            basicSalary: new library_1.Decimal(basicSalary),
            allowances: allowances || {},
            totalAllowances: new library_1.Decimal(totalAllowances),
            deductions: deductions || {},
            totalDeductions: new library_1.Decimal(totalDeductions),
            grossSalary: new library_1.Decimal(grossSalary),
            effectiveFrom: new Date(effectiveFrom),
            effectiveTo: effectiveTo ? new Date(effectiveTo) : null,
            reason,
            status: 'ACTIVE',
            approvedBy: req.user.id,
            approvedAt: new Date(),
        },
        include: {
            employee: {
                select: { firstName: true, lastName: true, employeeNumber: true },
            },
        },
    });
    // Create audit log
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'CREATE',
            entityType: 'salary_record',
            entityId: salaryRecord.id,
            newValues: { basicSalary, allowances, deductions },
            ipAddress: req.ip,
            userAgent: req.get('user-agent'),
        },
    });
    res.status(201).json(salaryRecord);
});
// ============ Payroll Runs ============
/**
 * @swagger
 * /payroll/runs:
 *   get:
 *     tags: [Payroll]
 *     summary: List payroll runs
 *     security:
 *       - bearerAuth: []
 */
router.get('/runs', (0, auth_1.requirePermissions)('payroll:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const result = await (0, database_1.paginate)(database_1.prisma.payrollRun, {
        where: { tenantId: req.user.tenantId },
        orderBy: { createdAt: 'desc' },
        include: {
            _count: { select: { payslips: true } },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /payroll/runs:
 *   post:
 *     tags: [Payroll]
 *     summary: Create payroll run
 *     security:
 *       - bearerAuth: []
 */
router.post('/runs', (0, auth_1.requirePermissions)('payroll:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('name').notEmpty().trim(),
    (0, express_validator_1.body)('periodStart').isISO8601(),
    (0, express_validator_1.body)('periodEnd').isISO8601(),
    (0, express_validator_1.body)('payDate').isISO8601(),
]), async (req, res) => {
    const { name, periodStart, periodEnd, payDate, departmentIds, employeeIds, notes } = req.body;
    // Check for overlapping payroll run
    const existing = await database_1.prisma.payrollRun.findFirst({
        where: {
            tenantId: req.user.tenantId,
            status: { not: 'CANCELLED' },
            OR: [
                {
                    periodStart: { lte: new Date(periodEnd) },
                    periodEnd: { gte: new Date(periodStart) },
                },
            ],
        },
    });
    if (existing) {
        throw new errorHandler_1.BadRequestError('A payroll run already exists for this period');
    }
    // Get employees to include
    const employeeWhere = {
        tenantId: req.user.tenantId,
        status: 'ACTIVE',
    };
    if (departmentIds?.length) {
        employeeWhere.departmentId = { in: departmentIds };
    }
    if (employeeIds?.length) {
        employeeWhere.id = { in: employeeIds };
    }
    const employees = await database_1.prisma.employee.findMany({
        where: employeeWhere,
        include: {
            salaryRecords: {
                where: { status: 'ACTIVE' },
                orderBy: { effectiveFrom: 'desc' },
                take: 1,
            },
        },
    });
    if (employees.length === 0) {
        throw new errorHandler_1.BadRequestError('No eligible employees found');
    }
    // Get payroll config
    const config = await database_1.prisma.payrollConfig.findFirst({
        where: { tenantId: req.user.tenantId },
    });
    // Create payroll run
    const payrollRun = await database_1.prisma.payrollRun.create({
        data: {
            tenantId: req.user.tenantId,
            name,
            periodStart: new Date(periodStart),
            periodEnd: new Date(periodEnd),
            payDate: new Date(payDate),
            status: 'DRAFT',
            totalEmployees: employees.length,
            totalGross: new library_1.Decimal(0),
            totalDeductions: new library_1.Decimal(0),
            totalNet: new library_1.Decimal(0),
            notes,
            processedBy: req.user.id,
        },
    });
    // Calculate payslips for each employee
    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;
    const workingDays = (0, dayjs_1.default)(periodEnd).diff((0, dayjs_1.default)(periodStart), 'day') + 1;
    for (const employee of employees) {
        const salary = employee.salaryRecords[0];
        if (!salary)
            continue;
        // Get attendance for period
        const attendance = await database_1.prisma.attendanceRecord.findMany({
            where: {
                employeeId: employee.id,
                date: {
                    gte: new Date(periodStart),
                    lte: new Date(periodEnd),
                },
            },
        });
        const presentDays = attendance.filter((a) => a.status === 'PRESENT').length;
        const leaveDays = attendance.filter((a) => a.status === 'ON_LEAVE').length;
        const absentDays = workingDays - presentDays - leaveDays;
        const totalOvertimeHours = attendance.reduce((sum, a) => sum + Number(a.overtimeHours || 0), 0);
        // Calculate earnings
        const basicSalary = Number(salary.basicSalary);
        const dailyRate = basicSalary / 30;
        const proRatedBasic = dailyRate * (presentDays + leaveDays);
        const overtimePay = (basicSalary / 30 / 8) * Number(config?.overtimeMultiplier || 1.5) * totalOvertimeHours;
        const totalAllowances = Number(salary.totalAllowances);
        const earnings = {
            basic: proRatedBasic,
            allowances: totalAllowances,
            overtime: overtimePay,
        };
        const grossPay = proRatedBasic + totalAllowances + overtimePay;
        // Calculate deductions
        const deductions = {};
        const taxRules = await database_1.prisma.taxRule.findMany({
            where: {
                tenantId: req.user.tenantId,
                isActive: true,
                OR: [
                    { minIncome: null },
                    { minIncome: { lte: grossPay } },
                ],
            },
        });
        let totalTax = 0;
        for (const rule of taxRules) {
            const taxable = Math.min(grossPay, Number(rule.maxIncome) || grossPay) - Number(rule.minIncome || 0);
            if (taxable > 0) {
                const tax = rule.isPercentage
                    ? taxable * (Number(rule.rate) / 100)
                    : Number(rule.fixedAmount || 0);
                deductions[rule.name] = tax;
                totalTax += tax;
            }
        }
        // Add salary deductions
        const salaryDeductions = salary.deductions;
        if (salaryDeductions) {
            for (const [key, value] of Object.entries(salaryDeductions)) {
                deductions[key] = value;
                totalTax += value;
            }
        }
        // Calculate leave without pay deduction
        if (absentDays > 0) {
            deductions['unpaidLeave'] = dailyRate * absentDays;
            totalTax += deductions['unpaidLeave'];
        }
        const netPay = grossPay - totalTax;
        await database_1.prisma.payslip.create({
            data: {
                tenantId: req.user.tenantId,
                payrollRunId: payrollRun.id,
                employeeId: employee.id,
                periodStart: new Date(periodStart),
                periodEnd: new Date(periodEnd),
                payDate: new Date(payDate),
                basicSalary: new library_1.Decimal(proRatedBasic),
                earnings,
                totalEarnings: new library_1.Decimal(grossPay),
                deductions,
                totalDeductions: new library_1.Decimal(totalTax),
                netPay: new library_1.Decimal(netPay),
                workingDays,
                presentDays,
                absentDays,
                leaveDays,
                overtimeHours: new library_1.Decimal(totalOvertimeHours),
                overtimePay: new library_1.Decimal(overtimePay),
                status: 'DRAFT',
            },
        });
        totalGross += grossPay;
        totalDeductions += totalTax;
        totalNet += netPay;
    }
    // Update payroll run totals
    const updatedRun = await database_1.prisma.payrollRun.update({
        where: { id: payrollRun.id },
        data: {
            totalGross: new library_1.Decimal(totalGross),
            totalDeductions: new library_1.Decimal(totalDeductions),
            totalNet: new library_1.Decimal(totalNet),
        },
        include: {
            _count: { select: { payslips: true } },
        },
    });
    res.status(201).json(updatedRun);
});
/**
 * @swagger
 * /payroll/runs/{id}:
 *   get:
 *     tags: [Payroll]
 *     summary: Get payroll run by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/runs/:id', (0, auth_1.requirePermissions)('payroll:read'), async (req, res) => {
    const payrollRun = await database_1.prisma.payrollRun.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
        include: {
            payslips: {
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
        },
    });
    if (!payrollRun) {
        throw new errorHandler_1.NotFoundError('Payroll run not found');
    }
    res.json(payrollRun);
});
/**
 * @swagger
 * /payroll/runs/{id}/approve:
 *   post:
 *     tags: [Payroll]
 *     summary: Approve payroll run
 *     security:
 *       - bearerAuth: []
 */
router.post('/runs/:id/approve', (0, auth_1.requirePermissions)('payroll:approve'), async (req, res) => {
    const payrollRun = await database_1.prisma.payrollRun.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: 'DRAFT',
        },
    });
    if (!payrollRun) {
        throw new errorHandler_1.NotFoundError('Payroll run not found or already processed');
    }
    const updated = await database_1.prisma.payrollRun.update({
        where: { id: req.params.id },
        data: {
            status: 'APPROVED',
            approvedBy: req.user.id,
            approvedAt: new Date(),
        },
    });
    // Update payslip statuses
    await database_1.prisma.payslip.updateMany({
        where: { payrollRunId: payrollRun.id },
        data: { status: 'APPROVED' },
    });
    res.json(updated);
});
/**
 * @swagger
 * /payroll/runs/{id}/process:
 *   post:
 *     tags: [Payroll]
 *     summary: Process payroll run for payment
 *     security:
 *       - bearerAuth: []
 */
router.post('/runs/:id/process', (0, auth_1.requirePermissions)('payroll:process'), async (req, res) => {
    const payrollRun = await database_1.prisma.payrollRun.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            status: 'APPROVED',
        },
    });
    if (!payrollRun) {
        throw new errorHandler_1.NotFoundError('Payroll run not found or not approved');
    }
    const updated = await database_1.prisma.payrollRun.update({
        where: { id: req.params.id },
        data: {
            status: 'PROCESSED',
            processedAt: new Date(),
        },
    });
    // Update payslip statuses
    await database_1.prisma.payslip.updateMany({
        where: { payrollRunId: payrollRun.id },
        data: { status: 'PAID', paidAt: new Date() },
    });
    res.json(updated);
});
// ============ Payslips ============
/**
 * @swagger
 * /payroll/payslips/my:
 *   get:
 *     tags: [Payroll]
 *     summary: Get my payslips
 *     security:
 *       - bearerAuth: []
 */
router.get('/payslips/my', async (req, res) => {
    if (!req.user.employeeId) {
        throw new errorHandler_1.BadRequestError('No employee profile linked');
    }
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const result = await (0, database_1.paginate)(database_1.prisma.payslip, {
        where: {
            employeeId: req.user.employeeId,
            status: 'PAID',
        },
        orderBy: { payDate: 'desc' },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /payroll/payslips/{id}:
 *   get:
 *     tags: [Payroll]
 *     summary: Get payslip by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/payslips/:id', async (req, res) => {
    const payslip = await database_1.prisma.payslip.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
        include: {
            employee: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                    employeeNumber: true,
                    department: { select: { name: true } },
                    designation: { select: { title: true } },
                },
            },
            payrollRun: { select: { name: true } },
        },
    });
    if (!payslip) {
        throw new errorHandler_1.NotFoundError('Payslip not found');
    }
    // Only allow access to own payslip or with permission
    if (payslip.employeeId !== req.user.employeeId && !req.user.role.permissions.includes('payroll:read')) {
        throw new errorHandler_1.BadRequestError('Not authorized to view this payslip');
    }
    res.json(payslip);
});
/**
 * @swagger
 * /payroll/summary:
 *   get:
 *     tags: [Payroll]
 *     summary: Get payroll summary
 *     security:
 *       - bearerAuth: []
 */
router.get('/summary', (0, auth_1.requirePermissions)('payroll:read'), async (req, res) => {
    const year = parseInt(req.query.year) || new Date().getFullYear();
    const monthlyData = await database_1.prisma.payrollRun.groupBy({
        by: ['periodStart'],
        where: {
            tenantId: req.user.tenantId,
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
        _count: true,
    });
    const totals = await database_1.prisma.payrollRun.aggregate({
        where: {
            tenantId: req.user.tenantId,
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
            totalEmployees: true,
        },
        _count: true,
    });
    res.json({
        year,
        monthlyData,
        totals,
    });
});
exports.default = router;
//# sourceMappingURL=payroll.routes.js.map