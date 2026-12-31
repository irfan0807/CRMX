import { Router } from 'express';
import { body, query } from 'express-validator';
import { Types } from 'mongoose';
import { Employee, Department, Designation, DocumentModel, SalaryRecord, LeaveBalance, AuditLog, User, Session } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';
import { assertSeats, EMPLOYED_STATUSES } from '../services/tenant-access';
import { forViewer } from '../services/employee-view';
import { assertInCompany, assertNoLoop, ownAndTeamIds, seesWholeCompany } from '../services/access-scope';
import { forClient, visibleDocuments } from '../services/document-access';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

// Fields a client may change through PUT /employees/:id. Anything else (tenantId,
// employeeNumber, deletedAt, ...) is ignored.
const UPDATABLE_FIELDS = [
  'firstName', 'lastName', 'middleName', 'displayName', 'email', 'personalEmail', 'phone', 'mobilePhone',
  'dateOfBirth', 'gender', 'maritalStatus', 'nationality', 'bloodGroup', 'departmentId', 'designationId',
  'managerId', 'employmentType', 'status', 'probationEndDate', 'confirmationDate', 'terminationDate', 'lastWorkingDay',
  'workLocationId', 'locationId', 'remoteWork', 'currentAddress', 'permanentAddress', 'bankName',
  'bankAccountNumber', 'taxId', 'emergencyContact', 'customFields', 'tags', 'avatar', 'bio',
  'taxRegime', 'taxDeclarations',
] as const;

const DATE_FIELDS = ['dateOfBirth', 'hireDate', 'probationEndDate', 'confirmationDate', 'terminationDate', 'lastWorkingDay'] as const;

const SEPARATED = ['TERMINATED', 'RESIGNED', 'RETIRED', 'DECEASED'];

/** Signs out and blocks the sign-in of an employee who has left. */
async function revokeAccess(tenantId: any, employeeId: any) {
  const users = await User.find({ tenantId, employeeId }).select('_id').lean();
  if (!users.length) return;
  const ids = users.map((u: any) => u._id);
  await User.updateMany({ _id: { $in: ids } }, { status: 'INACTIVE' });
  await Session.deleteMany({ userId: { $in: ids } });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Maps a grouped aggregate to rows of the form { <field>: value, _count: n }. */
function groupRows(rows: Array<{ _id: any; count: number }>, field: string) {
  return rows.map((r) => ({ [field]: r._id, _count: r.count }));
}

/**
 * @swagger
 * /employees:
 *   get:
 *     tags: [Employees]
 *     summary: List all employees
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  requirePermissions('employees:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('departmentId').optional(),
    query('status').optional(),
    query('search').optional(),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { departmentId, status, search } = req.query;

    const where: Record<string, any> = {
      tenantId: req.user!.tenantId,
      deletedAt: null,
    };

    if (departmentId) where.departmentId = departmentId;
    if (status) where.status = status;
    if (search) {
      // Every word has to match something, so "john smith" finds John Smith.
      const words = String(search).trim().split(/\s+/).slice(0, 6);
      where.$and = words.map((word) => {
        const pattern = new RegExp(escapeRegex(word), 'i');
        return { $or: [{ firstName: pattern }, { lastName: pattern }, { email: pattern }, { employeeNumber: pattern }] };
      });
    }

    const result = await paginate(Employee, where, page, limit, {
      sort: { createdAt: -1 },
      populate: [
        { path: 'department', select: 'name code' },
        { path: 'designation', select: 'name title' },
        { path: 'manager', select: 'firstName lastName' },
      ],
    });

    res.json({ ...result, data: result.data.map((e: any) => forViewer(req, e)) });
  },
);

/**
 * @swagger
 * /employees/{id}:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee by ID
 *     security:
 *       - bearerAuth: []
 */
// People can open their own record without employees:read; forViewer still decides which fields they see.
const selfOr = (permission: string) => (req: AuthRequest, res: any, next: any) =>
  req.user?.employeeId && String(req.user.employeeId) === String(req.params.id) ? next() : requirePermissions(permission)(req, res, next);

router.get('/:id', selfOr('employees:read'), async (req: AuthRequest, res) => {
  const employee = await Employee.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
    deletedAt: null,
  })
    .populate('department')
    .populate('designation')
    .populate({ path: 'manager', select: 'firstName lastName email' })
    .populate({ path: 'directReports', match: { deletedAt: null }, select: 'firstName lastName email' })
    .populate({ path: 'user', select: 'email status roleId', populate: { path: 'role' } })
    .populate({ path: 'salaryRecords', match: { status: 'ACTIVE' }, options: { limit: 1 } })
    .populate({ path: 'leaveBalances', populate: { path: 'leaveType' } });

  if (!employee) {
    throw new NotFoundError('Employee not found');
  }

  res.json(forViewer(req, employee));
});

/**
 * @swagger
 * /employees:
 *   post:
 *     tags: [Employees]
 *     summary: Create new employee
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  requirePermissions('employees:create'),
  validate([
    body('employeeNumber').notEmpty(),
    body('firstName').notEmpty().trim(),
    body('lastName').notEmpty().trim(),
    body('email').isEmail().normalizeEmail(),
    body('departmentId').notEmpty(),
    body('hireDate').isISO8601(),
    body('employmentType').optional().isIn(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'TEMPORARY', 'FREELANCE']),
  ]),
  async (req: AuthRequest, res) => {
    const {
      employeeNumber,
      firstName,
      lastName,
      email,
      personalEmail,
      phone,
      mobilePhone,
      dateOfBirth,
      gender,
      maritalStatus,
      nationality,
      departmentId,
      designationId,
      managerId,
      employmentType,
      hireDate,
      probationEndDate,
      workLocationId,
      remoteWork,
      currentAddress,
      permanentAddress,
      bankName,
      bankAccountNumber,
      taxId,
      emergencyContact,
      customFields,
      tags,
    } = req.body;

    const existing = await Employee.findOne({
      tenantId: req.user!.tenantId,
      $or: [{ employeeNumber }, { email }],
    });

    if (existing) {
      throw new BadRequestError(
        existing.employeeNumber === employeeNumber
          ? 'Employee number already exists'
          : 'Email already exists',
      );
    }

    const department = await Department.findOne({ _id: departmentId, tenantId: req.user!.tenantId });

    if (!department) {
      throw new BadRequestError('Invalid department');
    }
    await assertInCompany(Employee, req.user!.tenantId, managerId, 'Manager', { deletedAt: null });
    await assertInCompany(Designation, req.user!.tenantId, designationId, 'Designation');

    await assertSeats(String(req.user!.tenantId));

    const employee = await Employee.create({
      tenantId: req.user!.tenantId,
      employeeNumber,
      firstName,
      lastName,
      email,
      personalEmail,
      phone,
      mobilePhone,
      dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
      gender,
      maritalStatus,
      nationality,
      departmentId,
      designationId: designationId || undefined,
      managerId: managerId || undefined,
      employmentType: employmentType || 'FULL_TIME',
      status: 'ACTIVE',
      hireDate: new Date(hireDate),
      probationEndDate: probationEndDate ? new Date(probationEndDate) : undefined,
      workLocationId,
      remoteWork: remoteWork || false,
      currentAddress,
      permanentAddress,
      bankName,
      bankAccountNumber,
      taxId,
      emergencyContact,
      customFields: customFields || {},
      tags: tags || [],
    });

    await AuditLog.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'employee',
      entityId: String(employee._id),
      newValues: { employeeNumber, firstName, lastName, email },
    });

    const created = await Employee.findById(employee._id)
      .populate('department')
      .populate('designation')
      .populate({ path: 'manager', select: 'firstName lastName' });

    res.status(201).json(forViewer(req, created));
  },
);

/**
 * @swagger
 * /employees/{id}:
 *   put:
 *     tags: [Employees]
 *     summary: Update employee
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  requirePermissions('employees:update'),
  async (req: AuthRequest, res) => {
    const employee = await Employee.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    const updateData: Record<string, any> = {};
    for (const field of UPDATABLE_FIELDS) {
      if (req.body[field] !== undefined) updateData[field] = req.body[field];
    }
    // Accept the legacy name for the employment status
    if (req.body.employmentStatus !== undefined && updateData.status === undefined) {
      updateData.status = req.body.employmentStatus;
    }
    for (const field of DATE_FIELDS) {
      if (updateData[field]) updateData[field] = new Date(updateData[field]);
    }

    if (updateData.managerId && String(updateData.managerId) === String(employee._id)) {
      throw new BadRequestError('An employee cannot be their own manager');
    }
    await assertInCompany(Employee, req.user!.tenantId, updateData.managerId, 'Manager', { deletedAt: null });
    await assertInCompany(Department, req.user!.tenantId, updateData.departmentId, 'Department');
    await assertInCompany(Designation, req.user!.tenantId, updateData.designationId, 'Designation');
    for (const field of ['managerId', 'designationId'] as const) if (updateData[field] === '') updateData[field] = null;
    if (updateData.managerId) {
      await assertNoLoop(Employee, req.user!.tenantId, employee._id, updateData.managerId, 'managerId',
        'This manager reports to the employee, directly or through others');
    }
    // Bringing someone back from a leaver status takes a seat on the plan again.
    if (updateData.status && (EMPLOYED_STATUSES as readonly string[]).includes(updateData.status) && !(EMPLOYED_STATUSES as readonly string[]).includes(employee.status)) {
      await assertSeats(String(req.user!.tenantId));
    }
    // Someone leaving: record the last day if only one of the two dates was given.
    if (SEPARATED.includes(updateData.status)) {
      updateData.terminationDate = updateData.terminationDate || updateData.lastWorkingDay || new Date();
      updateData.lastWorkingDay = updateData.lastWorkingDay || updateData.terminationDate;
    }

    const updated = await Employee.findByIdAndUpdate(req.params.id, updateData, { new: true, runValidators: true })
      .populate('department')
      .populate('designation')
      .populate({ path: 'manager', select: 'firstName lastName' });

    if (SEPARATED.includes(updateData.status) && !SEPARATED.includes(employee.status)) {
      await revokeAccess(req.user!.tenantId, employee._id);
    }

    await AuditLog.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'employee',
      entityId: String(employee._id),
      oldValues: employee.toObject(),
      newValues: updateData,
    });

    res.json(forViewer(req, updated));
  },
);

/**
 * @swagger
 * /employees/{id}:
 *   delete:
 *     tags: [Employees]
 *     summary: Delete employee (soft delete)
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', requirePermissions('employees:delete'), async (req: AuthRequest, res) => {
  const employee = await Employee.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
    deletedAt: null,
  });

  if (!employee) {
    throw new NotFoundError('Employee not found');
  }

  await Employee.updateOne({ _id: employee._id }, { deletedAt: new Date() });
  await revokeAccess(req.user!.tenantId, employee._id);

  await AuditLog.create({
    tenantId: req.user!.tenantId,
    userId: req.user!.id,
    action: 'DELETE',
    entityType: 'employee',
    entityId: req.params.id,
  });

  res.json({ message: 'Employee deleted successfully' });
});

/**
 * @swagger
 * /employees/{id}/documents:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee documents
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/documents', selfOr('employees:read'), async (req: AuthRequest, res) => {
  const documents = await DocumentModel.find({
    $and: [{ employeeId: req.params.id, tenantId: req.user!.tenantId, status: 'ACTIVE' }, visibleDocuments(req)],
  }).sort({ createdAt: -1 });

  res.json(documents.map(forClient));
});

/**
 * @swagger
 * /employees/{id}/salary-history:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee salary history
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/salary-history', requirePermissions('payroll:read'), async (req: AuthRequest, res) => {
  const salaryRecords = await SalaryRecord.find({
    employeeId: req.params.id,
    tenantId: req.user!.tenantId,
  }).sort({ effectiveFrom: -1 });

  res.json(salaryRecords);
});

/**
 * @swagger
 * /employees/{id}/leave-balances:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee leave balances
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/leave-balances', selfOr('leaves:read'), async (req: AuthRequest, res) => {
  if (!seesWholeCompany(req, 'leaves') && !(await ownAndTeamIds(req)).includes(req.params.id)) {
    throw new NotFoundError('Employee not found');
  }
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  const balances = await LeaveBalance.find({
    employeeId: req.params.id,
    tenantId: req.user!.tenantId,
    year,
  }).populate('leaveType');

  res.json(balances);
});

/**
 * @swagger
 * /employees/{id}/org-chart:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee org chart (direct reports)
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/org-chart', requirePermissions('employees:read'), async (req: AuthRequest, res) => {
  // The chart shows who sits where and nothing else about them.
  const CARD = 'firstName lastName displayName email avatar employeeNumber status departmentId designationId managerId';
  const employee = await Employee.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
    deletedAt: null,
  })
    .select(CARD)
    .populate({ path: 'department', select: 'name code' })
    .populate({ path: 'designation', select: 'name title' })
    .populate({
      path: 'manager',
      select: 'firstName lastName avatar designationId',
      populate: { path: 'designation', select: 'name title' },
    })
    .populate({
      path: 'directReports',
      match: { deletedAt: null },
      select: 'firstName lastName avatar designationId managerId',
      populate: [
        { path: 'designation', select: 'name title' },
        { path: 'directReports', match: { deletedAt: null }, select: 'firstName lastName managerId' },
      ],
    });

  if (!employee) {
    throw new NotFoundError('Employee not found');
  }

  res.json(employee);
});

/**
 * @swagger
 * /employees/stats/overview:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee statistics
 *     security:
 *       - bearerAuth: []
 */
router.get('/stats/overview', requirePermissions('employees:read'), async (req: AuthRequest, res) => {
  const tenantId = new Types.ObjectId(req.user!.tenantId);
  const now = new Date();
  const base = { tenantId, deletedAt: null };

  const groupBy = (field: string) =>
    Employee.aggregate([
      { $match: base },
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    ]);

  const [
    totalEmployees,
    activeEmployees,
    onLeaveEmployees,
    newHiresThisMonth,
    byDepartment,
    byEmploymentType,
    byStatus,
  ] = await Promise.all([
    Employee.countDocuments(base),
    Employee.countDocuments({ ...base, status: 'ACTIVE' }),
    Employee.countDocuments({ ...base, status: 'ON_LEAVE' }),
    Employee.countDocuments({
      ...base,
      hireDate: { $gte: new Date(now.getFullYear(), now.getMonth(), 1) },
    }),
    groupBy('departmentId'),
    groupBy('employmentType'),
    groupBy('status'),
  ]);

  res.json({
    totalEmployees,
    activeEmployees,
    onLeaveEmployees,
    newHiresThisMonth,
    byDepartment: groupRows(byDepartment, 'departmentId'),
    byEmploymentType: groupRows(byEmploymentType, 'employmentType'),
    byStatus: groupRows(byStatus, 'employmentStatus'),
  });
});

export default router;
