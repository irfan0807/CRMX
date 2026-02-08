import { Router } from 'express';
import { body, query } from 'express-validator';
import dayjs from 'dayjs';
import { prisma, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';
import { Decimal } from '@prisma/client/runtime/library';

const router = Router();

router.use(authenticate);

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
router.get('/config', requirePermissions('payroll:read'), async (req: AuthRequest, res) => {
  let config = await prisma.payrollConfig.findFirst({
    where: { tenantId: req.user!.tenantId },
  });

  if (!config) {
    // Create default config
    config = await prisma.payrollConfig.create({
      data: {
        tenantId: req.user!.tenantId,
        payFrequency: 'MONTHLY',
        payDay: 25,
        currency: 'USD',
        overtimeMultiplier: new Decimal(1.5),
        workingDaysPerWeek: 5,
        workingHoursPerDay: new Decimal(8),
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
router.put(
  '/config',
  requirePermissions('payroll:manage'),
  validate([
    body('payFrequency').optional().isIn(['WEEKLY', 'BIWEEKLY', 'SEMI_MONTHLY', 'MONTHLY']),
    body('payDay').optional().isInt({ min: 1, max: 31 }),
  ]),
  async (req: AuthRequest, res) => {
    const existing = await prisma.payrollConfig.findFirst({
      where: { tenantId: req.user!.tenantId },
    });

    if (!existing) {
      throw new NotFoundError('Payroll config not found');
    }

    const config = await prisma.payrollConfig.update({
      where: { id: existing.id },
      data: {
        ...req.body,
        updatedAt: new Date(),
      },
    });

    res.json(config);
  },
);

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
router.get('/tax-rules', requirePermissions('payroll:read'), async (req: AuthRequest, res) => {
  const taxRules = await prisma.taxRule.findMany({
    where: {
      tenantId: req.user!.tenantId,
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
router.post(
  '/tax-rules',
  requirePermissions('payroll:manage'),
  validate([
    body('name').notEmpty().trim(),
    body('type').isIn(['INCOME_TAX', 'SOCIAL_SECURITY', 'INSURANCE', 'OTHER']),
    body('rate').isFloat({ min: 0, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const taxRule = await prisma.taxRule.create({
      data: {
        tenantId: req.user!.tenantId,
        ...req.body,
        isActive: true,
      },
    });

    res.status(201).json(taxRule);
  },
);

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
router.get(
  '/salary-records',
  requirePermissions('payroll:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { employeeId, status } = req.query;

    const where: any = {
      tenantId: req.user!.tenantId,
    };

    if (employeeId) where.employeeId = employeeId;
    if (status) where.status = status;

    const result = await paginate(
      prisma.salaryRecord,
      {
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
      },
      page,
      limit,
    );

    res.json(result);
  },
);

/**
 * @swagger
 * /payroll/salary-records:
 *   post:
 *     tags: [Payroll]
 *     summary: Create salary record
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/salary-records',
  requirePermissions('payroll:manage'),
  validate([
    body('employeeId').notEmpty(),
    body('basicSalary').isFloat({ min: 0 }),
    body('effectiveFrom').isISO8601(),
  ]),
  async (req: AuthRequest, res) => {
    const {
      employeeId,
      basicSalary,
      allowances,
      deductions,
      effectiveFrom,
      effectiveTo,
      reason,
    } = req.body;

    // Verify employee exists
    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, tenantId: req.user!.tenantId },
    });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    // End previous active salary record
    await prisma.salaryRecord.updateMany({
      where: {
        employeeId,
        status: 'ACTIVE',
        effectiveTo: null,
      },
      data: {
        effectiveTo: dayjs(effectiveFrom).subtract(1, 'day').toDate(),
        status: 'SUPERSEDED',
      },
    });

    const totalAllowances = allowances
      ? Object.values(allowances as Record<string, number>).reduce((a, b) => a + b, 0)
      : 0;
    const totalDeductions = deductions
      ? Object.values(deductions as Record<string, number>).reduce((a, b) => a + b, 0)
      : 0;
    const grossSalary = basicSalary + totalAllowances;

    const salaryRecord = await prisma.salaryRecord.create({
      data: {
        tenantId: req.user!.tenantId,
        employeeId,
        basicSalary: new Decimal(basicSalary),
        allowances: allowances || {},
        totalAllowances: new Decimal(totalAllowances),
        deductions: deductions || {},
        totalDeductions: new Decimal(totalDeductions),
        grossSalary: new Decimal(grossSalary),
        effectiveFrom: new Date(effectiveFrom),
        effectiveTo: effectiveTo ? new Date(effectiveTo) : null,
        reason,
        status: 'ACTIVE',
        approvedBy: req.user!.id,
        approvedAt: new Date(),
      },
      include: {
        employee: {
          select: { firstName: true, lastName: true, employeeNumber: true },
        },
      },
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
        action: 'CREATE',
        entityType: 'salary_record',
        entityId: salaryRecord.id,
        newValues: { basicSalary, allowances, deductions },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    });

    res.status(201).json(salaryRecord);
  },
);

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
router.get(
  '/runs',
  requirePermissions('payroll:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;

    const result = await paginate(
      prisma.payrollRun,
      {
        where: { tenantId: req.user!.tenantId },
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { payslips: true } },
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
 * /payroll/runs:
 *   post:
 *     tags: [Payroll]
 *     summary: Create payroll run
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/runs',
  requirePermissions('payroll:manage'),
  validate([
    body('name').notEmpty().trim(),
    body('periodStart').isISO8601(),
    body('periodEnd').isISO8601(),
    body('payDate').isISO8601(),
  ]),
  async (req: AuthRequest, res) => {
    const { name, periodStart, periodEnd, payDate, departmentIds, employeeIds, notes } = req.body;

    // Check for overlapping payroll run
    const existing = await prisma.payrollRun.findFirst({
      where: {
        tenantId: req.user!.tenantId,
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
      throw new BadRequestError('A payroll run already exists for this period');
    }

    // Get employees to include
    const employeeWhere: any = {
      tenantId: req.user!.tenantId,
      status: 'ACTIVE',
    };

    if (departmentIds?.length) {
      employeeWhere.departmentId = { in: departmentIds };
    }
    if (employeeIds?.length) {
      employeeWhere.id = { in: employeeIds };
    }

    const employees = await prisma.employee.findMany({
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
      throw new BadRequestError('No eligible employees found');
    }

    // Get payroll config
    const config = await prisma.payrollConfig.findFirst({
      where: { tenantId: req.user!.tenantId },
    });

    // Create payroll run
    const payrollRun = await prisma.payrollRun.create({
      data: {
        tenantId: req.user!.tenantId,
        name,
        periodStart: new Date(periodStart),
        periodEnd: new Date(periodEnd),
        payDate: new Date(payDate),
        status: 'DRAFT',
        totalEmployees: employees.length,
        totalGross: new Decimal(0),
        totalDeductions: new Decimal(0),
        totalNet: new Decimal(0),
        notes,
        processedBy: req.user!.id,
      },
    });

    // Calculate payslips for each employee
    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;

    const workingDays = dayjs(periodEnd).diff(dayjs(periodStart), 'day') + 1;

    for (const employee of employees) {
      const salary = employee.salaryRecords[0];
      if (!salary) continue;

      // Get attendance for period
      const attendance = await prisma.attendanceRecord.findMany({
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

      const earnings: Record<string, number> = {
        basic: proRatedBasic,
        allowances: totalAllowances,
        overtime: overtimePay,
      };

      const grossPay = proRatedBasic + totalAllowances + overtimePay;

      // Calculate deductions
      const deductions: Record<string, number> = {};
      const taxRules = await prisma.taxRule.findMany({
        where: {
          tenantId: req.user!.tenantId,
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
      const salaryDeductions = salary.deductions as Record<string, number>;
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

      await prisma.payslip.create({
        data: {
          tenantId: req.user!.tenantId,
          payrollRunId: payrollRun.id,
          employeeId: employee.id,
          periodStart: new Date(periodStart),
          periodEnd: new Date(periodEnd),
          payDate: new Date(payDate),
          basicSalary: new Decimal(proRatedBasic),
          earnings,
          totalEarnings: new Decimal(grossPay),
          deductions,
          totalDeductions: new Decimal(totalTax),
          netPay: new Decimal(netPay),
          workingDays,
          presentDays,
          absentDays,
          leaveDays,
          overtimeHours: new Decimal(totalOvertimeHours),
          overtimePay: new Decimal(overtimePay),
          status: 'DRAFT',
        },
      });

      totalGross += grossPay;
      totalDeductions += totalTax;
      totalNet += netPay;
    }

    // Update payroll run totals
    const updatedRun = await prisma.payrollRun.update({
      where: { id: payrollRun.id },
      data: {
        totalGross: new Decimal(totalGross),
        totalDeductions: new Decimal(totalDeductions),
        totalNet: new Decimal(totalNet),
      },
      include: {
        _count: { select: { payslips: true } },
      },
    });

    res.status(201).json(updatedRun);
  },
);

/**
 * @swagger
 * /payroll/runs/{id}:
 *   get:
 *     tags: [Payroll]
 *     summary: Get payroll run by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/runs/:id', requirePermissions('payroll:read'), async (req: AuthRequest, res) => {
  const payrollRun = await prisma.payrollRun.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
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
    throw new NotFoundError('Payroll run not found');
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
router.post(
  '/runs/:id/approve',
  requirePermissions('payroll:approve'),
  async (req: AuthRequest, res) => {
    const payrollRun = await prisma.payrollRun.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
        status: 'DRAFT',
      },
    });

    if (!payrollRun) {
      throw new NotFoundError('Payroll run not found or already processed');
    }

    const updated = await prisma.payrollRun.update({
      where: { id: req.params.id },
      data: {
        status: 'APPROVED',
        approvedBy: req.user!.id,
        approvedAt: new Date(),
      },
    });

    // Update payslip statuses
    await prisma.payslip.updateMany({
      where: { payrollRunId: payrollRun.id },
      data: { status: 'APPROVED' },
    });

    res.json(updated);
  },
);

/**
 * @swagger
 * /payroll/runs/{id}/process:
 *   post:
 *     tags: [Payroll]
 *     summary: Process payroll run for payment
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/runs/:id/process',
  requirePermissions('payroll:process'),
  async (req: AuthRequest, res) => {
    const payrollRun = await prisma.payrollRun.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
        status: 'APPROVED',
      },
    });

    if (!payrollRun) {
      throw new NotFoundError('Payroll run not found or not approved');
    }

    const updated = await prisma.payrollRun.update({
      where: { id: req.params.id },
      data: {
        status: 'PROCESSED',
        processedAt: new Date(),
      },
    });

    // Update payslip statuses
    await prisma.payslip.updateMany({
      where: { payrollRunId: payrollRun.id },
      data: { status: 'PAID', paidAt: new Date() },
    });

    res.json(updated);
  },
);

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
router.get('/payslips/my', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) {
    throw new BadRequestError('No employee profile linked');
  }

  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 12;

  const result = await paginate(
    prisma.payslip,
    {
      where: {
        employeeId: req.user!.employeeId,
        status: 'PAID',
      },
      orderBy: { payDate: 'desc' },
    },
    page,
    limit,
  );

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
router.get('/payslips/:id', async (req: AuthRequest, res) => {
  const payslip = await prisma.payslip.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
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
    throw new NotFoundError('Payslip not found');
  }

  // Only allow access to own payslip or with permission
  if (payslip.employeeId !== req.user!.employeeId && !req.user!.role.permissions.includes('payroll:read')) {
    throw new BadRequestError('Not authorized to view this payslip');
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
router.get('/summary', requirePermissions('payroll:read'), async (req: AuthRequest, res) => {
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  const monthlyData = await prisma.payrollRun.groupBy({
    by: ['periodStart'],
    where: {
      tenantId: req.user!.tenantId,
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

  const totals = await prisma.payrollRun.aggregate({
    where: {
      tenantId: req.user!.tenantId,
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

export default router;
