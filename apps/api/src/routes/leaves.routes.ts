import { Router } from 'express';
import { body, query } from 'express-validator';
import dayjs from 'dayjs';
import { db, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';


const LEAVE_POPULATE = [
  { path: 'employee', select: 'firstName lastName email avatar' },
  { path: 'leaveType', select: 'name code' },
];
const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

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

    if (employeeId) filter.employeeId = employeeId;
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

/**
 * @swagger
 * /leaves/requests:
 *   get:
 *     tags: [Leaves]
 *     summary: Get leave requests
 *     security:
 *       - bearerAuth: []
 */
router.get('/requests', async (req: AuthRequest, res) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;

  const filter: any = { tenantId: req.user!.tenantId };

  // Approvers see every request in the tenant; everyone else sees their own.
  const canApprove = req.user!.role.permissions.includes('leaves:approve');
  if (!canApprove) {
    if (!req.user!.employeeId) {
      res.json({ data: [], meta: { total: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: false } });
      return;
    }
    filter.employeeId = req.user!.employeeId;
  }
  if (req.query.status) filter.status = req.query.status;

  const result = await paginate(db.LeaveRequest, filter, page, limit, {
    sort: { createdAt: -1 },
    populate: LEAVE_POPULATE,
  });

  res.json(result);
});

/**
 * @swagger
 * /leaves/{id}:
 *   get:
 *     tags: [Leaves]
 *     summary: Get leave request by ID
 *     security:
 *       - bearerAuth: []
 */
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

  res.json(leave);
});

/**
 * @swagger
 * /leaves:
 *   post:
 *     tags: [Leaves]
 *     summary: Create leave request
 *     security:
 *       - bearerAuth: []
 */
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
    const employeeId = req.body.employeeId || req.user!.employeeId;

    if (!employeeId) {
      throw new BadRequestError('Employee ID is required');
    }

    const { leaveTypeId, startDate, endDate, reason, isHalfDay, halfDayType, documents } = req.body;

    // Verify leave type
    const leaveType = await db.LeaveType.findOne({
      _id: leaveTypeId,
      tenantId: req.user!.tenantId,
      isActive: true,
    });

    if (!leaveType) {
      throw new BadRequestError('Invalid leave type');
    }

    // Calculate total days
    const start = dayjs(startDate);
    const end = dayjs(endDate);

    if (end.isBefore(start)) {
      throw new BadRequestError('End date must be after start date');
    }

    let totalDays = end.diff(start, 'day') + 1;
    if (isHalfDay) totalDays = 0.5;

    // Check minimum notice
    const noticeDays = start.diff(dayjs(), 'day');
    if (leaveType.minDaysNotice && noticeDays < leaveType.minDaysNotice) {
      throw new BadRequestError(`Minimum ${leaveType.minDaysNotice} days notice required`);
    }

    // Check max consecutive days
    if (leaveType.maxConsecutive && totalDays > leaveType.maxConsecutive) {
      throw new BadRequestError(`Maximum ${leaveType.maxConsecutive} consecutive days allowed`);
    }

    // Check balance
    const year = start.year();
    const balance = await db.LeaveBalance.findOne({
      employeeId,
      leaveTypeId,
      year,
    });

    const available = balance
      ? Number(balance.allocated || 0) + Number(balance.carryForward || 0) - Number(balance.used || 0) - Number(balance.pending || 0)
      : Number(leaveType.defaultDays || 0);

    if (totalDays > available) {
      throw new BadRequestError(`Insufficient leave balance. Available: ${available} days`);
    }

    // Check overlapping leaves
    const overlapping = await db.LeaveRequest.findOne({
      employeeId,
      status: { $in: ['PENDING', 'APPROVED'] },
      $or: [
        {
          startDate: { $lte: new Date(endDate) },
          endDate: { $gte: new Date(startDate) },
        },
      ],
    });

    if (overlapping) {
      throw new BadRequestError('Leave dates overlap with existing request');
    }

    const leave = await db.LeaveRequest.create({
      tenantId: req.user!.tenantId,
      employeeId,
      leaveTypeId,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      isHalfDay: isHalfDay || false,
      halfDayType,
      totalDays,
      reason,
      status: leaveType.requiresApproval ? 'PENDING' : 'APPROVED',
      documents: documents || [],
    });

    // Update pending balance
    if (balance) {
      await db.LeaveBalance.findByIdAndUpdate(balance._id, {
        $inc: { pending: totalDays },
      });
    }

    res.status(201).json(leave);
  },
);

/**
 * @swagger
 * /leaves/{id}/approve:
 *   post:
 *     tags: [Leaves]
 *     summary: Approve leave request
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/approve',
  requirePermissions('leaves:approve'),
  validate([body('comment').optional()]),
  async (req: AuthRequest, res) => {
    const leave = await db.LeaveRequest.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: 'PENDING',
    });

    if (!leave) {
      throw new NotFoundError('Leave request not found or already processed');
    }

    const updated = await db.LeaveRequest.findByIdAndUpdate(
      req.params.id,
      {
        status: 'APPROVED',
        approverId: req.user!.id,
        approverComment: req.body.comment,
        approvedAt: new Date(),
      },
      { new: true }
    ).populate('leaveTypeId');

    // Update leave balance
    const year = dayjs(leave.startDate).year();
    await db.LeaveBalance.updateMany(
      {
        employeeId: leave.employeeId,
        leaveTypeId: leave.leaveTypeId,
        year,
      },
      {
        $inc: {
          used: Number(leave.totalDays),
          pending: -Number(leave.totalDays),
        },
      }
    );

    res.json(updated);
  },
);

/**
 * @swagger
 * /leaves/{id}/reject:
 *   post:
 *     tags: [Leaves]
 *     summary: Reject leave request
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/reject',
  requirePermissions('leaves:approve'),
  validate([body('comment').notEmpty()]),
  async (req: AuthRequest, res) => {
    const leave = await db.LeaveRequest.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: 'PENDING',
    });

    if (!leave) {
      throw new NotFoundError('Leave request not found or already processed');
    }

    const updated = await db.LeaveRequest.findByIdAndUpdate(
      req.params.id,
      {
        status: 'REJECTED',
        approverId: req.user!.id,
        approverComment: req.body.comment,
        approvedAt: new Date(),
      },
      { new: true }
    ).populate('leaveTypeId');

    // Restore pending balance
    const year = dayjs(leave.startDate).year();
    await db.LeaveBalance.updateMany(
      {
        employeeId: leave.employeeId,
        leaveTypeId: leave.leaveTypeId,
        year,
      },
      {
        $inc: { pending: -Number(leave.totalDays) },
      }
    );

    res.json(updated);
  },
);

/**
 * @swagger
 * /leaves/{id}/cancel:
 *   post:
 *     tags: [Leaves]
 *     summary: Cancel leave request
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/cancel',
  validate([body('reason').notEmpty()]),
  async (req: AuthRequest, res) => {
    const leave = await db.LeaveRequest.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: { $in: ['PENDING', 'APPROVED'] },
    });

    if (!leave) {
      throw new NotFoundError('Leave request not found or cannot be cancelled');
    }

    // Only allow employee or admin to cancel
    if (leave.employeeId?.toString() !== req.user!.employeeId && !req.user!.role.permissions.includes('leaves:manage')) {
      throw new BadRequestError('Not authorized to cancel this leave');
    }

    const updated = await db.LeaveRequest.findByIdAndUpdate(
      req.params.id,
      {
        status: 'CANCELLED',
        cancelReason: req.body.reason,
        cancelledAt: new Date(),
      },
      { new: true }
    );

    // Restore balance
    const year = dayjs(leave.startDate).year();
    if (leave.status === 'APPROVED') {
      await db.LeaveBalance.updateMany(
        {
          employeeId: leave.employeeId,
          leaveTypeId: leave.leaveTypeId,
          year,
        },
        {
          $inc: { used: -Number(leave.totalDays) },
        }
      );
    } else {
      await db.LeaveBalance.updateMany(
        {
          employeeId: leave.employeeId,
          leaveTypeId: leave.leaveTypeId,
          year,
        },
        {
          $inc: { pending: -Number(leave.totalDays) },
        }
      );
    }

    res.json(updated);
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
