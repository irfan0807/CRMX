import { Types } from 'mongoose';
import { Router } from 'express';
import { body, query } from 'express-validator';
import dayjs from 'dayjs';
import { db, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest, hasPermission } from '../middleware/auth';
import { NotFoundError, BadRequestError, ConflictError } from '../middleware/errorHandler';
import { calculatePayslip } from '../services/payroll-calc';
import { buildPayslipPdf } from '../services/payslip-pdf';
import { setSalary } from '../services/salary';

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
      currency: 'INR',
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
    // A new customer may set up payroll before anyone has opened it, so create the config if needed.
    const config = await db.PayrollConfig.findOneAndUpdate(
      { tenantId: req.user!.tenantId },
      {
        $set: { ...pickFields(req.body, PAYROLL_CONFIG_FIELDS), updatedAt: new Date() },
        $setOnInsert: { tenantId: req.user!.tenantId, ...defaultsMissingFrom(req.body) },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    res.json(config);
  },
);

const PAYROLL_CONFIG_FIELDS = [
  'name', 'country', 'currency', 'payFrequency', 'payDay', 'overtimeMultiplier',
  'overtimeEnabled', 'workingDaysPerWeek', 'workingHoursPerDay', 'effectiveFrom', 'effectiveTo',
  'statutory',
];
const PAYROLL_CONFIG_DEFAULTS: Record<string, any> = {
  payFrequency: 'MONTHLY', payDay: 25, currency: 'INR', overtimeMultiplier: 1.5, workingDaysPerWeek: 5, workingHoursPerDay: 8,
};
/** Defaults for a new config, leaving out whatever the request sets itself. */
function defaultsMissingFrom(source: any) {
  const out: Record<string, any> = { effectiveFrom: new Date() };
  for (const [k, v] of Object.entries(PAYROLL_CONFIG_DEFAULTS)) if (!source || source[k] === undefined) out[k] = v;
  if (source?.effectiveFrom !== undefined) delete out.effectiveFrom;
  return out;
}
function pickFields(source: any, fields: string[]) {
  const out: Record<string, any> = {};
  for (const f of fields) if (source && source[f] !== undefined) out[f] = source[f];
  return out;
}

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

    const salaryRecord = await setSalary({
      tenantId: req.user!.tenantId,
      employeeId,
      basicSalary,
      components,
      currency: req.body.currency,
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

/** A live payslip that already pays this person for any day of the period. */
function overlappingPayslip(tenantId: string, employeeId: unknown, start: Date, end: Date, savedBefore?: unknown) {
  return db.Payslip.findOne({
    tenantId,
    employeeId: employeeId as any,
    status: { $ne: 'CANCELLED' },
    payPeriodStart: { $lte: end },
    payPeriodEnd: { $gte: start },
    ...(savedBefore ? { _id: { $lt: savedBefore as any } } : {}),
  }).select('_id status payPeriodStart payPeriodEnd').lean();
}
const overlapMessage = (p: any) =>
  `This person already has a payslip for ${dayjs(p.payPeriodStart).format('D MMM YYYY')} to ${dayjs(p.payPeriodEnd).format('D MMM YYYY')} (${String(p.status).toLowerCase()})`;

/** Own payslips are shown once they are paid; drafts and approvals are for people with payroll access. */
function mayOpenPayslip(req: AuthRequest, payslip: any): boolean {
  if (hasPermission(req, 'payroll:read')) return true;
  const owner = String(payslip.employeeId?._id ?? payslip.employeeId);
  return Boolean(req.user!.employeeId) && owner === String(req.user!.employeeId) && payslip.status === 'PAID';
}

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
 * /payroll/tax-openings:
 *   post:
 *     tags: [Payroll]
 *     summary: Load salary and income tax already paid this financial year outside CRMX
 *     description: >
 *       Body { openings: [{ employeeId, financialYear (e.g. 2026-27), grossSalary, incomeTaxDeducted,
 *       professionalTax?, employeePf? }] }. Used for TDS when a company moves to CRMX mid-year
 *       or an employee joins from another employer. Re-sending replaces the figures.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/tax-openings',
  requirePermissions('payroll:manage'),
  validate([
    body('openings').isArray({ min: 1, max: 5000 }),
    body('openings.*.employeeId').notEmpty(),
    body('openings.*.financialYear').matches(/^\d{4}-\d{2}$/),
    body('openings.*.grossSalary').isFloat({ min: 0 }),
    body('openings.*.incomeTaxDeducted').isFloat({ min: 0 }),
    body('openings.*.professionalTax').optional().isFloat({ min: 0 }),
    body('openings.*.employeePf').optional().isFloat({ min: 0 }),
    body('openings.*.basicSalary').optional().isFloat({ min: 0 }),
    body('openings.*.hraReceived').optional().isFloat({ min: 0 }),
  ]),
  async (req: AuthRequest, res) => {
    const tenantId = req.user!.tenantId;
    const openings: any[] = req.body.openings;
    const ids = [...new Set(openings.map((o) => String(o.employeeId)))];
    if (ids.some((id) => !Types.ObjectId.isValid(id))) throw new BadRequestError('Invalid employeeId');
    const found = await db.Employee.find({ tenantId, _id: { $in: ids }, deletedAt: null }).select('_id').lean();
    if (found.length !== ids.length) throw new NotFoundError('Employee not found');
    const result = await db.TaxOpening.bulkWrite(openings.map((o) => ({
      updateOne: {
        filter: { tenantId, employeeId: o.employeeId, financialYear: o.financialYear },
        update: {
          $set: {
            grossSalary: Number(o.grossSalary),
            incomeTaxDeducted: Number(o.incomeTaxDeducted),
            professionalTax: Number(o.professionalTax || 0),
            employeePf: Number(o.employeePf || 0),
            basicSalary: Number(o.basicSalary || 0),
            hraReceived: Number(o.hraReceived || 0),
          },
        },
        upsert: true,
      },
    })));
    res.json({ saved: result.upsertedCount + result.matchedCount });
  },
);

/**
 * @swagger
 * /payroll/payslips:
 *   post:
 *     tags: [Payroll]
 *     summary: Generate payslip (optional oneTimeEarnings, such as a bonus, are taxed in full that month)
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
    body('oneTimeEarnings').optional().isArray({ max: 10 }),
    body('oneTimeEarnings.*.name').isString().trim().isLength({ min: 1, max: 60 }),
    body('oneTimeEarnings.*.amount').isFloat({ gt: 0, max: 100000000 }),
  ]),
  async (req: AuthRequest, res) => {
    const { employeeId, payPeriodStart, payPeriodEnd } = req.body;
    const tenantId = req.user!.tenantId;

    if (dayjs(payPeriodEnd).isBefore(dayjs(payPeriodStart))) {
      throw new BadRequestError('Pay period end must be after its start');
    }

    // Anyone on the roll during the period, including people who joined or left in it.
    const employee = await db.Employee.findOne({ _id: employeeId, tenantId, deletedAt: null }).lean();
    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    const existing = await overlappingPayslip(tenantId, employeeId, new Date(payPeriodStart), new Date(payPeriodEnd));
    if (existing) {
      throw new ConflictError(overlapMessage(existing));
    }

    const oneTime = (req.body.oneTimeEarnings || []).map((e: any) => ({ name: String(e.name).trim(), amount: Number(e.amount) }));
    const calc = await calculatePayslip(tenantId, employee, new Date(payPeriodStart), new Date(payPeriodEnd), oneTime);
    if (!calc) {
      throw new BadRequestError('No salary record covers this period, or the employee was not on the roll');
    }

    let payslip;
    try {
      payslip = await db.Payslip.create({
        tenantId,
        employeeId,
        payPeriodStart: new Date(payPeriodStart),
        payPeriodEnd: new Date(payPeriodEnd),
        basicSalary: calc.basic,
        grossSalary: calc.gross,
        netSalary: calc.net,
        totalDeductions: calc.totalDeductions,
        earnings: calc.earnings,
        deductions: calc.deductions,
        currency: calc.currency,
        paidDays: calc.paidDays,
        lossOfPayDays: calc.lossOfPayDays,
        incomeTax: calc.incomeTax,
        status: 'DRAFT',
      });
    } catch (e: any) {
      if (e?.code === 11000) throw new ConflictError('A payslip for this period already exists');
      throw e;
    }
    // Two requests for overlapping periods at the same moment: the one saved first stays.
    const clash = await overlappingPayslip(tenantId, employeeId, new Date(payPeriodStart), new Date(payPeriodEnd), payslip._id);
    if (clash) {
      await db.Payslip.deleteOne({ _id: payslip._id });
      throw new ConflictError(overlapMessage(clash));
    }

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
    tenantId: req.user!.tenantId,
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

  if (!payslip || !mayOpenPayslip(req, payslip)) {
    throw new NotFoundError('Payslip not found');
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
 * /payroll/runs:
 *   post:
 *     tags: [Payroll]
 *     summary: Run payroll for a month (month=YYYY-MM). Makes a draft payslip for everyone on the roll who has none yet.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/runs',
  requirePermissions('payroll:manage'),
  validate([body('month').matches(/^\d{4}-(0[1-9]|1[0-2])$/)]),
  async (req: AuthRequest, res) => {
    const tenantId = req.user!.tenantId;
    // Pay periods are calendar dates at UTC midnight, the same as single payslips use.
    const [year, monthNo] = String(req.body.month).split('-').map(Number);
    const start = new Date(Date.UTC(year, monthNo - 1, 1));
    const end = new Date(Date.UTC(year, monthNo, 0));
    if (dayjs(start).isAfter(dayjs().add(1, 'month'))) {
      throw new BadRequestError('Payroll can be run at most one month ahead');
    }

    const employees = await db.Employee.find({ tenantId, deletedAt: null, hireDate: { $lte: new Date(end.getTime() + 86_399_999) } }).lean();
    const existing = await db.Payslip.find({
      tenantId,
      payPeriodStart: { $lte: new Date(end.getTime() + 86_399_999) },
      payPeriodEnd: { $gte: start },
      status: { $ne: 'CANCELLED' },
    }).select('employeeId payPeriodStart payPeriodEnd status').lean();
    const done = new Map(existing.map((p) => [String(p.employeeId), p]));
    const day = (d: Date) => dayjs(d).format('YYYY-MM-DD');

    let created = 0;
    let alreadyDone = 0;
    let notOnRoll = 0;
    const failed: { employeeNumber: string; reason: string }[] = [];
    for (const employee of employees) {
      const slip = done.get(String(employee._id));
      if (slip) {
        // Paid for the whole month already, or for some other days in it that someone must sort out by hand.
        if (new Date(slip.payPeriodStart) <= start && day(slip.payPeriodEnd) >= day(end)) alreadyDone += 1;
        else failed.push({ employeeNumber: employee.employeeNumber, reason: overlapMessage(slip) });
        continue;
      }
      try {
        const calc = await calculatePayslip(tenantId, employee, start, end, []);
        if (!calc) { notOnRoll += 1; continue; }
        await db.Payslip.create({
          tenantId,
          employeeId: employee._id,
          payPeriodStart: start,
          payPeriodEnd: end,
          basicSalary: calc.basic,
          grossSalary: calc.gross,
          netSalary: calc.net,
          totalDeductions: calc.totalDeductions,
          earnings: calc.earnings,
          deductions: calc.deductions,
          currency: calc.currency,
          paidDays: calc.paidDays,
          lossOfPayDays: calc.lossOfPayDays,
          incomeTax: calc.incomeTax,
          status: 'DRAFT',
        });
        created += 1;
      } catch (e: any) {
        if (e?.code === 11000) { alreadyDone += 1; continue; }
        failed.push({ employeeNumber: employee.employeeNumber, reason: e?.message || 'Could not calculate' });
      }
    }

    res.status(201).json({ month: req.body.month, created, alreadyDone, notOnRoll, failed: failed.slice(0, 50), failedCount: failed.length });
  },
);

/**
 * @swagger
 * /payroll/payslips/{id}/pdf:
 *   get:
 *     tags: [Payroll]
 *     summary: Download a payslip as a PDF (own payslip, or with payroll:read)
 *     security:
 *       - bearerAuth: []
 */
router.get('/payslips/:id/pdf', async (req: AuthRequest, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw new NotFoundError('Payslip not found');
  const payslip = await db.Payslip.findOne({ _id: req.params.id, tenantId: req.user!.tenantId }).lean();
  if (!payslip || !mayOpenPayslip(req, payslip)) throw new NotFoundError('Payslip not found');
  const [employee, tenant] = await Promise.all([
    db.Employee.findOne({ _id: payslip.employeeId, tenantId: req.user!.tenantId })
      .populate([{ path: 'departmentId', select: 'name' }, { path: 'designationId', select: 'title' }])
      .lean(),
    db.Tenant.findById(req.user!.tenantId).lean(),
  ]);
  if (!employee || !tenant) throw new NotFoundError('Payslip not found');
  const { buffer, filename } = await buildPayslipPdf(payslip as any, employee as any, tenant as any);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(buffer);
});

/**
 * @swagger
 * /payroll/month-summary:
 *   get:
 *     tags: [Payroll]
 *     summary: One month's payroll in figures (totals, components, departments), month=YYYY-MM
 *     security:
 *       - bearerAuth: []
 */
router.get('/month-summary', requirePermissions('payroll:read'), async (req: AuthRequest, res) => {
  const tenantId = new Types.ObjectId(req.user!.tenantId);
  const notCancelled = { tenantId, status: { $ne: 'CANCELLED' } };

  // Months that have payslips, newest first
  const monthRows = await db.Payslip.aggregate([
    { $match: notCancelled },
    { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$payPeriodStart' } } } },
    { $sort: { _id: -1 } },
    { $limit: 24 },
  ]);
  const months: string[] = monthRows.map((m) => m._id);
  const asked = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : undefined;
  const month = asked || months[0] || dayjs().format('YYYY-MM');
  const start = dayjs(`${month}-01`).startOf('month').toDate();
  const end = dayjs(`${month}-01`).endOf('month').toDate();

  const payslips = await db.Payslip.find({ ...notCancelled, payPeriodStart: { $gte: start, $lte: end } })
    .select('employeeId grossSalary totalDeductions netSalary earnings deductions status')
    .lean();
  const employeeIds = payslips.map((p) => p.employeeId);
  const [employees, departments, activeEmployees, config] = await Promise.all([
    db.Employee.find({ tenantId, _id: { $in: employeeIds } }).select('departmentId').lean(),
    db.Department.find({ tenantId }).select('name').lean(),
    db.Employee.countDocuments({ tenantId, status: { $in: ['ACTIVE', 'PROBATION', 'NOTICE_PERIOD', 'ON_LEAVE'] }, deletedAt: null }),
    db.PayrollConfig.findOne({ tenantId }).sort({ effectiveFrom: -1 }).lean(),
  ]);
  const deptOf = new Map(employees.map((e) => [String(e._id), String(e.departmentId)]));
  const deptName = new Map(departments.map((d) => [String(d._id), d.name]));

  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) || 0) + (Number(v) || 0));
  const earnings = new Map<string, number>();
  const deductions = new Map<string, number>();
  const depts = new Map<string, { name: string; employees: number; gross: number; deductions: number; net: number }>();
  const statusCounts: Record<string, number> = {};
  let gross = 0, totalDeductions = 0, net = 0;
  for (const p of payslips) {
    gross += p.grossSalary || 0;
    totalDeductions += p.totalDeductions || 0;
    net += p.netSalary || 0;
    statusCounts[p.status] = (statusCounts[p.status] || 0) + 1;
    for (const e of (p.earnings || []) as any[]) add(earnings, e.name || 'Other', e.amount);
    for (const d of (p.deductions || []) as any[]) add(deductions, d.name || 'Other', d.amount);
    const dId = deptOf.get(String(p.employeeId)) || 'none';
    const row = depts.get(dId) || { name: deptName.get(dId) || 'No department', employees: 0, gross: 0, deductions: 0, net: 0 };
    row.employees += 1; row.gross += p.grossSalary || 0; row.deductions += p.totalDeductions || 0; row.net += p.netSalary || 0;
    depts.set(dId, row);
  }
  const toList = (m: Map<string, number>) => [...m.entries()].map(([name, amount]) => ({ name, amount: Math.round(amount) })).sort((a, b) => b.amount - a.amount);

  res.json({
    month,
    months,
    currency: config?.currency || 'INR',
    payDay: config?.payDay || null,
    payFrequency: config?.payFrequency || 'MONTHLY',
    activeEmployees,
    payslipCount: payslips.length,
    statusCounts,
    totals: { gross: Math.round(gross), deductions: Math.round(totalDeductions), net: Math.round(net), averageNet: payslips.length ? Math.round(net / payslips.length) : 0 },
    earnings: toList(earnings),
    deductions: toList(deductions),
    departments: [...depts.values()].map((d) => ({ ...d, gross: Math.round(d.gross), deductions: Math.round(d.deductions), net: Math.round(d.net) })).sort((a, b) => b.gross - a.gross),
  });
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
