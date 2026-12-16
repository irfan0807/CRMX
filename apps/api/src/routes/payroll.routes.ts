import { Types } from 'mongoose';
import { Router } from 'express';
import { body, query } from 'express-validator';
import dayjs from 'dayjs';
import { db, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';

const router: ReturnType<typeof Router> = Router();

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
  let config = await db.PayrollConfig.findOne({
    tenantId: req.user!.tenantId,
  });

  if (!config) {
    // Create default config
    config = await db.PayrollConfig.create({
      tenantId: req.user!.tenantId,
      payFrequency: 'MONTHLY',
      payDay: 25,
      currency: 'USD',
      overtimeMultiplier: 1.5,
      workingDaysPerWeek: 5,
      workingHoursPerDay: 8,
      effectiveFrom: new Date(),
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
    const existing = await db.PayrollConfig.findOne({
      tenantId: req.user!.tenantId,
    });

    if (!existing) {
      throw new NotFoundError('Payroll config not found');
    }

    const config = await db.PayrollConfig.findByIdAndUpdate(
      existing._id,
      {
        ...req.body,
        updatedAt: new Date(),
      },
      { new: true }
    );

    res.json(config);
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
    const { employeeId } = req.query;

    const filter: any = {
      tenantId: req.user!.tenantId,
    };

    if (employeeId) filter.employeeId = employeeId;

    const result = await paginate(
      db.SalaryRecord,
      filter,
      page,
      limit,
      { sort: { effectiveFrom: -1 } },
    );

    // Populate employee data
    if (result.data && result.data.length > 0) {
      await db.SalaryRecord.populate(result.data, {
        path: 'employeeId',
        select: 'firstName lastName employeeNumber departmentId designationId',
        populate: [
          { path: 'departmentId', select: 'name' },
          { path: 'designationId', select: 'title' },
        ],
      });
    }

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
      components,
      effectiveFrom,
      effectiveTo,
    } = req.body;

    // Verify employee exists
    const employee = await db.Employee.findOne({
      _id: employeeId,
      tenantId: req.user!.tenantId,
    });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    // End previous salary record
    await db.SalaryRecord.updateMany(
      {
        employeeId,
        effectiveTo: null,
      },
      {
        effectiveTo: dayjs(effectiveFrom).subtract(1, 'day').toDate(),
      }
    );

    const salaryRecord = await db.SalaryRecord.create({
      tenantId: req.user!.tenantId,
      employeeId,
      basicSalary,
      currency: 'USD',
      components: components || [],
      effectiveFrom: new Date(effectiveFrom),
      effectiveTo: effectiveTo ? new Date(effectiveTo) : null,
    });

    // Populate employee data
    await db.SalaryRecord.populate(salaryRecord, {
      path: 'employeeId',
      select: 'firstName lastName employeeNumber',
    });

    // Create audit log
    await db.AuditLog.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'salary_record',
      entityId: salaryRecord._id?.toString(),
      newValues: { basicSalary, components },
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    res.status(201).json(salaryRecord);
  },
);

// ============ Payslips ============

/**
 * @swagger
 * /payroll/payslips:
 *   get:
 *     tags: [Payroll]
 *     summary: List payslips
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/payslips',
  requirePermissions('payroll:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { employeeId, status } = req.query;

    const filter: any = {
      tenantId: req.user!.tenantId,
    };

    if (employeeId) filter.employeeId = employeeId;
    if (status) filter.status = status;

    const result = await paginate(
      db.Payslip,
      filter,
      page,
      limit,
      { sort: { payPeriodStart: -1 } },
    );

    // Populate employee data
    if (result.data && result.data.length > 0) {
      await db.Payslip.populate(result.data, {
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
 * /payroll/payslips:
 *   post:
 *     tags: [Payroll]
 *     summary: Generate payslip
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/payslips',
  requirePermissions('payroll:manage'),
  validate([
    body('employeeId').notEmpty(),
    body('payPeriodStart').isISO8601(),
    body('payPeriodEnd').isISO8601(),
  ]),
  async (req: AuthRequest, res) => {
    const { employeeId, payPeriodStart, payPeriodEnd } = req.body;

    // Get employee with salary record
    const employee = await db.Employee.findOne({
      _id: employeeId,
      tenantId: req.user!.tenantId,
      status: 'ACTIVE',
    });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    // Get latest salary record
    const salaryRecord = await db.SalaryRecord.findOne({
      employeeId,
      effectiveFrom: { $lte: new Date(payPeriodStart) },
      $or: [
        { effectiveTo: null },
        { effectiveTo: { $gte: new Date(payPeriodEnd) } },
      ],
    }).sort({ effectiveFrom: -1 });

    if (!salaryRecord) {
      throw new BadRequestError('No active salary record found for this employee');
    }

    // Get payroll config
    const config = await db.PayrollConfig.findOne({
      tenantId: req.user!.tenantId,
    });

    // Get attendance for period
    const attendance = await db.AttendanceRecord.find({
      employeeId,
      date: {
        $gte: new Date(payPeriodStart),
        $lte: new Date(payPeriodEnd),
      },
    });

    const workingDays = dayjs(payPeriodEnd).diff(dayjs(payPeriodStart), 'day') + 1;
    const presentDays = attendance.filter((a: any) => a.status === 'PRESENT').length;
    const leaveDays = attendance.filter((a: any) => a.status === 'ON_LEAVE').length;
    const absentDays = Math.max(0, workingDays - presentDays - leaveDays);
    const totalOvertimeHours = attendance.reduce((sum: number, a: any) => sum + Number(a.overtime || 0), 0);

    // Calculate earnings
    const basicSalary = Number(salaryRecord.basicSalary);
    const dailyRate = basicSalary / 30;
    const proRatedBasic = dailyRate * (presentDays + leaveDays);
    const overtimePay = (basicSalary / 30 / 8) * Number(config?.overtimeMultiplier || 1.5) * totalOvertimeHours;

    // Calculate component-based earnings and deductions
    const earnings: any[] = [
      { name: 'Basic Salary', amount: proRatedBasic },
      { name: 'Overtime', amount: overtimePay },
    ];

    const deductions: any[] = [];

    // Add components from salary record
    if (salaryRecord.components && Array.isArray(salaryRecord.components)) {
      salaryRecord.components.forEach((comp: any) => {
        if (comp.type === 'ALLOWANCE' || comp.type === 'EARNING') {
          earnings.push({ name: comp.name, amount: Number(comp.amount || 0) });
        } else if (comp.type === 'DEDUCTION') {
          deductions.push({ name: comp.name, amount: Number(comp.amount || 0) });
        }
      });
    }

    // Deduct for unpaid leave
    if (absentDays > 0) {
      deductions.push({ name: 'Unpaid Leave', amount: dailyRate * absentDays });
    }

    const totalEarnings = earnings.reduce((sum, e) => sum + e.amount, 0);
    const totalDeductions = deductions.reduce((sum, d) => sum + d.amount, 0);
    const grossSalary = totalEarnings;
    const netSalary = grossSalary - totalDeductions;

    const payslip = await db.Payslip.create({
      tenantId: req.user!.tenantId,
      employeeId,
      payPeriodStart: new Date(payPeriodStart),
      payPeriodEnd: new Date(payPeriodEnd),
      basicSalary: proRatedBasic,
      grossSalary,
      netSalary,
      totalDeductions,
      earnings,
      deductions,
      status: 'DRAFT',
    });

    // Populate employee data
    await db.Payslip.populate(payslip, {
      path: 'employeeId',
      select: 'firstName lastName employeeNumber departmentId',
      populate: { path: 'departmentId', select: 'name' },
    });

    res.status(201).json(payslip);
  },
);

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
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 12;

  // Users without an employee profile (such as a system admin) have no payslips.
  if (!req.user!.employeeId) {
    res.json({ data: [], meta: { total: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: false } });
    return;
  }

  const filter = {
    employeeId: req.user!.employeeId,
    status: 'PAID',
  };

  const result = await paginate(
    db.Payslip,
    filter,
    page,
    limit,
    { sort: { payPeriodStart: -1 } },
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
  const payslip = await db.Payslip.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  }).populate([
    {
      path: 'employeeId',
      select: 'firstName lastName email employeeNumber departmentId designationId',
      populate: [
        { path: 'departmentId', select: 'name' },
        { path: 'designationId', select: 'title' },
      ],
    },
  ]);

  if (!payslip) {
    throw new NotFoundError('Payslip not found');
  }

  // Only allow access to own payslip or with permission
  const payslipEmployeeId = (payslip.employeeId as any)?._id?.toString() || payslip.employeeId?.toString();
  if (payslipEmployeeId !== req.user!.employeeId && !req.user!.role.permissions.includes('payroll:read')) {
    throw new BadRequestError('Not authorized to view this payslip');
  }

  res.json(payslip);
});

/**
 * @swagger
 * /payroll/payslips/{id}/approve:
 *   post:
 *     tags: [Payroll]
 *     summary: Approve payslip
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/payslips/:id/approve',
  requirePermissions('payroll:approve'),
  async (req: AuthRequest, res) => {
    const payslip = await db.Payslip.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: 'DRAFT',
    });

    if (!payslip) {
      throw new NotFoundError('Payslip not found or already processed');
    }

    const updated = await db.Payslip.findByIdAndUpdate(
      req.params.id,
      { status: 'APPROVED' },
      { new: true }
    );

    res.json(updated);
  },
);

/**
 * @swagger
 * /payroll/payslips/{id}/pay:
 *   post:
 *     tags: [Payroll]
 *     summary: Mark payslip as paid
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/payslips/:id/pay',
  requirePermissions('payroll:process'),
  async (req: AuthRequest, res) => {
    const payslip = await db.Payslip.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: 'APPROVED',
    });

    if (!payslip) {
      throw new NotFoundError('Payslip not found or not approved');
    }

    const updated = await db.Payslip.findByIdAndUpdate(
      req.params.id,
      {
        status: 'PAID',
        paidAt: new Date(),
        paymentReference: req.body.paymentReference,
      },
      { new: true }
    );

    res.json(updated);
  },
);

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

  // Monthly data using aggregation
  const monthlyData = await db.Payslip.aggregate([
    {
      $match: {
        tenantId: new Types.ObjectId(req.user!.tenantId),
        status: 'PAID',
        payPeriodStart: {
          $gte: new Date(`${year}-01-01`),
          $lte: new Date(`${year}-12-31`),
        },
      },
    },
    {
      $group: {
        _id: { $month: '$payPeriodStart' },
        totalGross: { $sum: '$grossSalary' },
        totalDeductions: { $sum: '$totalDeductions' },
        totalNet: { $sum: '$netSalary' },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  // Totals
  const totals = await db.Payslip.aggregate([
    {
      $match: {
        tenantId: new Types.ObjectId(req.user!.tenantId),
        status: 'PAID',
        payPeriodStart: {
          $gte: new Date(`${year}-01-01`),
          $lte: new Date(`${year}-12-31`),
        },
      },
    },
    {
      $group: {
        _id: null,
        totalGross: { $sum: '$grossSalary' },
        totalDeductions: { $sum: '$totalDeductions' },
        totalNet: { $sum: '$netSalary' },
        totalEmployees: { $addToSet: '$employeeId' },
        count: { $sum: 1 },
      },
    },
    {
      $project: {
        totalGross: 1,
        totalDeductions: 1,
        totalNet: 1,
        totalEmployees: { $size: '$totalEmployees' },
        count: 1,
      },
    },
  ]);

  res.json({
    year,
    monthlyData,
    totals: totals.length > 0 ? totals[0] : {
      totalGross: 0,
      totalDeductions: 0,
      totalNet: 0,
      totalEmployees: 0,
      count: 0,
    },
  });
});

export default router;
