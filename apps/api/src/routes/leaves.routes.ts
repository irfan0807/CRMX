import { Router } from 'express';
import { body, query } from 'express-validator';
import dayjs from 'dayjs';
import { db, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest, hasFullAccess, hasPermission } from '../middleware/auth';
import { NotFoundError, BadRequestError, ForbiddenError, ConflictError } from '../middleware/errorHandler';
import { countLeaveDays, ensureBalance, reportIds } from '../services/leave-days';


const LEAVE_POPULATE = [
  { path: 'employee', select: 'firstName lastName email avatar' },
  { path: 'leaveType', select: 'name code' },
];
const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

/** The caller plus everyone who reports to them. */
async function visibleEmployeeIds(req: AuthRequest): Promise<string[]> {
  if (!req.user!.employeeId) return [];
  const reports = await reportIds(req.user!.tenantId, req.user!.employeeId);
  return [String(req.user!.employeeId), ...reports];
}

/** Whether the caller may approve or reject this employee's leave. */
async function assertCanDecide(req: AuthRequest, leave: any) {
  if (req.user!.employeeId && String(leave.employeeId) === String(req.user!.employeeId)) {
    throw new ForbiddenError('You cannot approve or reject your own leave');
  }
  if (hasFullAccess(req, 'leaves')) return;
  const reports = req.user!.employeeId ? await reportIds(req.user!.tenantId, req.user!.employeeId) : [];
  if (!reports.includes(String(leave.employeeId))) {
    throw new ForbiddenError("Only the employee's manager or HR can decide this request");
  }
}

const balanceKey = (leave: any) => ({
  employeeId: leave.employeeId,
  leaveTypeId: leave.leaveTypeId,
  year: dayjs(leave.startDate).year(),
});

// ============ Leave Types ============

/**
 * @swagger
 * /leaves/types:
 *   get:
 *     tags: [Leaves]
 *     summary: List leave types
 *     security:
 *       - bearerAuth: []
 */
router.get('/types', async (req: AuthRequest, res) => {
  const leaveTypes = await db.LeaveType.find({
    tenantId: req.user!.tenantId,
    isActive: true,
  }).sort({ name: 1 });

  res.json(leaveTypes);
});

/**
 * @swagger
 * /leaves/types:
 *   post:
 *     tags: [Leaves]
 *     summary: Create leave type
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/types',
  requirePermissions('leaves:manage'),
  validate([
    body('name').notEmpty().trim(),
    body('code').notEmpty().trim(),
    body('defaultDays').isFloat({ min: 0 }),
  ]),
  async (req: AuthRequest, res) => {
    const {
      name,
      code,
      description,
      defaultDays,
      maxDays,
      isPaid,
      requiresApproval,
      requiresDocument,
      minDaysNotice,
      maxConsecutive,
      allowCarryForward,
      maxCarryForward,
      allowEncashment,
      encashmentRate,
      applicableGender,
      color,
    } = req.body;

    const existing = await db.LeaveType.findOne({
      code,
      tenantId: req.user!.tenantId,
    });

    if (existing) {
      throw new BadRequestError('Leave type code already exists');
    }

    const leaveType = await db.LeaveType.create({
      tenantId: req.user!.tenantId,
      name,
      code,
      description,
      defaultDays,
      maxDays,
      isPaid: isPaid ?? true,
      requiresApproval: requiresApproval ?? true,
      requiresDocument: requiresDocument ?? false,
      minDaysNotice: minDaysNotice ?? 0,
      maxConsecutive,
      allowCarryForward: allowCarryForward ?? false,
      maxCarryForward,
      allowEncashment: allowEncashment ?? false,
      encashmentRate,
      applicableGender,
      color: color || '#3B82F6',
      isActive: true,
    });

    res.status(201).json(leaveType);
  },
);

// ============ Leave Requests ============

/**
 * @swagger
 * /leaves:
 *   get:
 *     tags: [Leaves]
 *     summary: List leave requests
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  requirePermissions('leaves:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('employeeId').optional(),
    query('status').optional(),
    query('leaveTypeId').optional(),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { employeeId, status, leaveTypeId, startDate, endDate } = req.query;

    const filter: any = {
      tenantId: req.user!.tenantId,
    };

    // HR and admins see the whole company; a manager sees their own team and themselves.
    if (!hasFullAccess(req, 'leaves')) {
      const visible = await visibleEmployeeIds(req);
      if (employeeId && !visible.includes(String(employeeId))) throw new ForbiddenError('You can only see leave for yourself and your team');
      filter.employeeId = employeeId ? employeeId : { $in: visible };
    } else if (employeeId) {
      filter.employeeId = employeeId;
    }
    if (status) filter.status = status;
    if (leaveTypeId) filter.leaveTypeId = leaveTypeId;
    if (startDate || endDate) {
      filter.$or = [
        {
          startDate: {
            ...(startDate && { $gte: new Date(startDate as string) }),
            ...(endDate && { $lte: new Date(endDate as string) }),
          },
        },
        {
          endDate: {
            ...(startDate && { $gte: new Date(startDate as string) }),
            ...(endDate && { $lte: new Date(endDate as string) }),
          },
        },
      ];
    }

    const result = await paginate(db.LeaveRequest, filter, page, limit, {
      sort: { createdAt: -1 },
      populate: LEAVE_POPULATE,
    });

    res.json(result);
  },
);

/**
 * @swagger
 * /leaves/my:
 *   get:
 *     tags: [Leaves]
 *     summary: Get my leave requests
 *     security:
 *       - bearerAuth: []
 */
router.get('/my', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) {
    throw new BadRequestError('No employee profile linked');
  }

  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;

  const result = await paginate(
    db.LeaveRequest,
    { employeeId: req.user!.employeeId },
    page,
    limit,
    { sort: { createdAt: -1 }, populate: LEAVE_POPULATE }
  );

  res.json(result);
});

/**
 * @swagger
 * /leaves/my/balances:
 *   get:
 *     tags: [Leaves]
 *     summary: Get my leave balances
 *     security:
 *       - bearerAuth: []
 */
router.get('/my/balances', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) {
    throw new BadRequestError('No employee profile linked');
  }

  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  const balances = await db.LeaveBalance.find({
    employeeId: req.user!.employeeId,
    year,
  }).populate('leaveTypeId');

  res.json(balances);
});

/**
 * @swagger
 * /leaves/balances:
 *   get:
 *     tags: [Leaves]
 *     summary: Get leave balances (redirects to my/balances for now)
 *     security:
 *       - bearerAuth: []
 */
router.get('/balances', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) {
    throw new BadRequestError('No employee profile linked');
  }

  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  const balances = await db.LeaveBalance.find({
    employeeId: req.user!.employeeId,
    year,
  }).populate('leaveTypeId');

  res.json(balances);
});

router.get('/requests', async (req: AuthRequest, res) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;

  const filter: any = { tenantId: req.user!.tenantId };

  // HR and admins see every request; managers see their team's; everyone else sees their own.
  if (!hasFullAccess(req, 'leaves')) {
    if (!req.user!.employeeId) {
      res.json({ data: [], meta: { total: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: false } });
      return;
    }
    if (hasPermission(req, 'leaves:approve')) {
      const reports = await reportIds(req.user!.tenantId, req.user!.employeeId);
      filter.employeeId = req.query.mine === 'true' ? req.user!.employeeId : { $in: reports };
    } else {
      filter.employeeId = req.user!.employeeId;
    }
  }
  if (req.query.status) filter.status = req.query.status;

  const result = await paginate(db.LeaveRequest, filter, page, limit, {
    sort: { createdAt: -1 },
    populate: LEAVE_POPULATE,
  });

  res.json(result);
});

/**
 * Opening balances, for a company moving from another system mid-year.
 * Body: { balances: [{ employeeId, leaveTypeId, year, allocated, used?, carryForward? }] }
 */
router.post(
  '/balances/opening',
  requirePermissions('leaves:manage'),
  validate([body('balances').isArray({ min: 1, max: 5000 })]),
  async (req: AuthRequest, res) => {
    const tenantId = req.user!.tenantId;
    const rows: any[] = req.body.balances;
    const isId = (v: any) => /^[a-f0-9]{24}$/i.test(String(v));
    const empIds = [...new Set(rows.map((r) => String(r.employeeId)).filter(isId))];
    const typeIds = [...new Set(rows.map((r) => String(r.leaveTypeId)).filter(isId))];
    const [emps, types] = await Promise.all([
      db.Employee.find({ _id: { $in: empIds }, tenantId }).select('_id').lean(),
      db.LeaveType.find({ _id: { $in: typeIds }, tenantId }).select('_id').lean(),
    ]);
    const okEmp = new Set(emps.map((e: any) => String(e._id)));
    const okType = new Set(types.map((t: any) => String(t._id)));
    const results = { success: 0, failed: 0, errors: [] as any[] };
    const ops: any[] = [];
    for (const r of rows) {
      const year = Number(r.year);
      const allocated = Number(r.allocated);
      const used = Number(r.used || 0);
      const carryForward = Number(r.carryForward || 0);
      let error = '';
      if (!okEmp.has(String(r.employeeId))) error = 'Employee not found';
      else if (!okType.has(String(r.leaveTypeId))) error = 'Leave type not found';
      else if (!Number.isInteger(year) || year < 2000 || year > 2100) error = 'Invalid year';
      else if (![allocated, used, carryForward].every((n) => Number.isFinite(n) && n >= 0)) error = 'Days must be zero or more';
      if (error) {
        results.failed++;
        results.errors.push({ employeeId: r.employeeId, leaveTypeId: r.leaveTypeId, error });
        continue;
      }
      ops.push({
        updateOne: {
          filter: { employeeId: r.employeeId, leaveTypeId: r.leaveTypeId, year },
          update: { $set: { tenantId, allocated, used, carryForward }, $setOnInsert: { pending: 0 } },
          upsert: true,
        },
      });
      results.success++;
    }
    if (ops.length) await db.LeaveBalance.bulkWrite(ops, { ordered: false });
    res.json(results);
  },
);

router.get('/:id', async (req: AuthRequest, res) => {
  const leave = await db.LeaveRequest.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  })
    .populate('employeeId', 'firstName lastName email departmentId')
    .populate('leaveTypeId');

  if (!leave) {
    throw new NotFoundError('Leave request not found');
  }

  const ownerId = String((leave.employeeId as any)?._id ?? leave.employeeId);
  if (!hasFullAccess(req, 'leaves') && ownerId !== String(req.user!.employeeId)) {
    const reports = req.user!.employeeId && hasPermission(req, 'leaves:approve')
      ? await reportIds(req.user!.tenantId, req.user!.employeeId)
      : [];
    if (!reports.includes(ownerId)) throw new NotFoundError('Leave request not found');
  }

  res.json(leave);
});

router.post(
  '/',
  validate([
    body('leaveTypeId').notEmpty(),
    body('startDate').isISO8601(),
    body('endDate').isISO8601(),
    body('reason').optional(),
    body('isHalfDay').optional().isBoolean(),
    body('halfDayType').optional().isIn(['FIRST_HALF', 'SECOND_HALF']),
  ]),
  async (req: AuthRequest, res) => {
    const tenantId = req.user!.tenantId;
    let employeeId: any = req.user!.employeeId;
    // Filing for someone else is for HR only.
    if (req.body.employeeId && String(req.body.employeeId) !== String(req.user!.employeeId)) {
      if (!hasFullAccess(req, 'leaves')) {
        throw new ForbiddenError('You can only apply for your own leave');
      }
      employeeId = req.body.employeeId;
    }

    if (!employeeId) {
      throw new BadRequestError('Employee ID is required');
    }

    const employee: any = await db.Employee.findOne({ _id: employeeId, tenantId, deletedAt: null }).lean();
    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    const { leaveTypeId, startDate, endDate, reason, isHalfDay, halfDayType, documents } = req.body;

    const leaveType = await db.LeaveType.findOne({
      _id: leaveTypeId,
      tenantId,
      isActive: true,
    });

    if (!leaveType) {
      throw new BadRequestError('Invalid leave type');
    }

    const start = dayjs(startDate);
    const end = dayjs(endDate);

    if (end.isBefore(start)) {
      throw new BadRequestError('End date must be after start date');
    }
    if (isHalfDay && !end.isSame(start, 'day')) {
      throw new BadRequestError('A half day must start and end on the same date');
    }
    if (start.year() !== end.year()) {
      throw new BadRequestError('Split leave that crosses the new year into two requests');
    }

    // Count working days only: weekends and holidays are not leave.
    const workingDays = await countLeaveDays(tenantId, new Date(startDate), new Date(endDate), employee);
    if (workingDays === 0) {
      throw new BadRequestError('These dates are all weekends or holidays');
    }
    const totalDays = isHalfDay ? 0.5 : workingDays;

    const noticeDays = start.diff(dayjs(), 'day');
    if (leaveType.minDaysNotice && noticeDays < leaveType.minDaysNotice) {
      throw new BadRequestError(`Minimum ${leaveType.minDaysNotice} days notice required`);
    }

    if (leaveType.maxConsecutive && totalDays > leaveType.maxConsecutive) {
      throw new BadRequestError(`Maximum ${leaveType.maxConsecutive} working days in a row allowed`);
    }

    // Paid leave draws on a balance; it is created from the yearly allowance if missing.
    const balance = leaveType.isPaid !== false
      ? await ensureBalance(tenantId, employee, leaveType, start.year())
      : null;
    if (balance) {
      const available = Number(balance.allocated || 0) + Number(balance.carryForward || 0)
        - Number(balance.used || 0) - Number(balance.pending || 0);
      if (totalDays > available) {
        throw new BadRequestError(`Insufficient leave balance. Available: ${available} days`);
      }
    }

    const overlapping = await db.LeaveRequest.findOne({
      tenantId,
      employeeId,
      status: { $in: ['PENDING', 'APPROVED'] },
      startDate: { $lte: new Date(endDate) },
      endDate: { $gte: new Date(startDate) },
    });

    if (overlapping) {
      throw new ConflictError('Leave dates overlap with an existing request');
    }

    const autoApproved = !leaveType.requiresApproval;
    let leave;
    try {
      leave = await db.LeaveRequest.create({
        tenantId,
        employeeId,
        leaveTypeId,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        isHalfDay: isHalfDay || false,
        halfDayType,
        totalDays,
        reason,
        status: autoApproved ? 'APPROVED' : 'PENDING',
        ...(autoApproved ? { approvedAt: new Date() } : {}),
        documents: documents || [],
      });
    } catch (e: any) {
      // A second identical submit racing the first one.
      if (e?.code === 11000) throw new ConflictError('This leave request was already submitted');
      throw e;
    }

    if (balance) {
      await db.LeaveBalance.updateOne(
        { _id: balance._id },
        { $inc: autoApproved ? { used: totalDays } : { pending: totalDays } },
      );
    }

    res.status(201).json(leave);
  },
);

async function decideLeave(req: AuthRequest, decision: 'APPROVED' | 'REJECTED') {
  const leave = await db.LeaveRequest.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  });
  if (!leave) {
    throw new NotFoundError('Leave request not found');
  }
  await assertCanDecide(req, leave);

  // Only one decision wins, even when two approvers click at the same moment.
  const updated = await db.LeaveRequest.findOneAndUpdate(
    { _id: leave._id, tenantId: req.user!.tenantId, status: 'PENDING' },
    {
      status: decision,
      approverId: req.user!.id,
      approverComment: req.body.comment,
      approvedAt: new Date(),
    },
    { new: true },
  ).populate('leaveTypeId');

  if (!updated) {
    throw new ConflictError(`This request was already ${String(leave.status).toLowerCase()}`);
  }

  const days = Number(leave.totalDays);
  await db.LeaveBalance.updateOne(
    balanceKey(leave),
    { $inc: decision === 'APPROVED' ? { used: days, pending: -days } : { pending: -days } },
  );
  return updated;
}

router.post(
  '/:id/approve',
  requirePermissions('leaves:approve'),
  validate([body('comment').optional()]),
  async (req: AuthRequest, res) => {
    res.json(await decideLeave(req, 'APPROVED'));
  },
);

router.post(
  '/:id/reject',
  requirePermissions('leaves:approve'),
  validate([body('comment').notEmpty()]),
  async (req: AuthRequest, res) => {
    res.json(await decideLeave(req, 'REJECTED'));
  },
);

router.post(
  '/:id/cancel',
  validate([body('reason').notEmpty()]),
  async (req: AuthRequest, res) => {
    const leave = await db.LeaveRequest.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
    });

    if (!leave) {
      throw new NotFoundError('Leave request not found');
    }

    if (String(leave.employeeId) !== String(req.user!.employeeId) && !hasFullAccess(req, 'leaves')) {
      throw new ForbiddenError('Not authorized to cancel this leave');
    }

    // Atomic: the balance moves once even if cancel is pressed twice.
    const before = await db.LeaveRequest.findOneAndUpdate(
      { _id: leave._id, tenantId: req.user!.tenantId, status: { $in: ['PENDING', 'APPROVED'] } },
      { status: 'CANCELLED', cancelReason: req.body.reason, cancelledAt: new Date() },
      { new: false },
    );
    if (!before) {
      throw new ConflictError('This request can no longer be cancelled');
    }

    const days = Number(before.totalDays);
    await db.LeaveBalance.updateOne(
      balanceKey(before),
      { $inc: before.status === 'APPROVED' ? { used: -days } : { pending: -days } },
    );

    res.json(await db.LeaveRequest.findById(before._id));
  },
);

/**
 * @swagger
 * /leaves/calendar:
 *   get:
 *     tags: [Leaves]
 *     summary: Get leave calendar
 *     security:
 *       - bearerAuth: []
 */
router.get('/calendar/view', requirePermissions('leaves:read'), async (req: AuthRequest, res) => {
  const startDate = req.query.startDate as string || dayjs().startOf('month').format('YYYY-MM-DD');
  const endDate = req.query.endDate as string || dayjs().endOf('month').format('YYYY-MM-DD');

  const leaves = await db.LeaveRequest.find({
    tenantId: req.user!.tenantId,
    status: { $in: ['APPROVED', 'PENDING'] },
    $or: [
      { startDate: { $gte: new Date(startDate), $lte: new Date(endDate) } },
      { endDate: { $gte: new Date(startDate), $lte: new Date(endDate) } },
      { startDate: { $lte: new Date(startDate) }, endDate: { $gte: new Date(endDate) } },
    ],
  })
    .populate('employeeId', 'firstName lastName avatar departmentId')
    .populate('leaveTypeId', 'name color')
    .sort({ startDate: 1 });

  res.json(leaves);
});

export default router;
