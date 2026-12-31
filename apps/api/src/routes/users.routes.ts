import { Router } from 'express';
import { body, query } from 'express-validator';
import { hashPassword } from '../services/password';
import { User, Role, Employee, AuditLog } from '@super-crm/database';
import { paginate } from '../config/database';
import { config } from '../config';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';
import { assertInCompany } from '../services/access-scope';
import { archivedEmail, releaseDeletedEmail } from '../services/deleted-users';
import { forViewer } from '../services/employee-view';
import { assertMayGrant } from '../services/role-grants';
import { endAllSessions } from '../services/sessions';

const router: ReturnType<typeof Router> = Router();

// All routes require authentication
router.use(authenticate);

// Fields that must never be returned to clients
const SENSITIVE_FIELDS = '-passwordHash -resetToken -resetTokenExpiry -mfaSecret';

// Fields a client may change through PUT /users/:id (anything else is ignored)
const UPDATABLE_FIELDS = ['firstName', 'lastName', 'phone', 'roleId', 'employeeId', 'status', 'mustChangePassword'] as const;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * @swagger
 * /users:
 *   get:
 *     tags: [Users]
 *     summary: List all users
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: List of users
 */
router.get(
  '/',
  requirePermissions('users:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const search = req.query.search as string;

    const where: Record<string, any> = {
      tenantId: req.user!.tenantId,
      deletedAt: null,
    };

    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      where.$or = [{ email: pattern }, { firstName: pattern }, { lastName: pattern }];
    }

    const result = await paginate(User, where, page, limit, {
      sort: { createdAt: -1 },
      select: SENSITIVE_FIELDS,
      populate: [
        { path: 'role' },
        {
          path: 'employee',
          select: 'employeeNumber departmentId',
          populate: { path: 'department', select: 'name' },
        },
      ],
    });

    res.json(result);
  },
);

/**
 * @swagger
 * /users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: Get user by ID
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: User details
 *       404:
 *         description: User not found
 */
router.get('/:id', requirePermissions('users:read'), async (req: AuthRequest, res) => {
  const user = await User.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
    deletedAt: null,
  })
    .select(SENSITIVE_FIELDS)
    .populate('role')
    .populate('tenant')
    .populate({
      path: 'employee',
      populate: [{ path: 'department' }, { path: 'designation' }],
    });

  if (!user) {
    throw new NotFoundError('User not found');
  }

  const out: any = user.toJSON();
  out.employee = forViewer(req, out.employee);
  res.json(out);
});

/**
 * @swagger
 * /users:
 *   post:
 *     tags: [Users]
 *     summary: Create new user
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password, firstName, lastName, roleId]
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *               firstName:
 *                 type: string
 *               lastName:
 *                 type: string
 *               roleId:
 *                 type: string
 *               phone:
 *                 type: string
 *               employeeId:
 *                 type: string
 *               status:
 *                 type: string
 *                 enum: [ACTIVE, INACTIVE, PENDING, SUSPENDED]
 *     responses:
 *       201:
 *         description: User created
 */
router.post(
  '/',
  requirePermissions('users:create'),
  validate([
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 8 }),
    body('firstName').notEmpty().trim(),
    body('lastName').notEmpty().trim(),
    body('roleId').notEmpty(),
    body('phone').optional(),
    body('employeeId').optional(),
    body('status').optional().isIn(['ACTIVE', 'INACTIVE', 'PENDING', 'SUSPENDED']),
  ]),
  async (req: AuthRequest, res) => {
    const { email, password, firstName, lastName, roleId, phone, employeeId, status } = req.body;

    await releaseDeletedEmail(req.user!.tenantId, email);
    const existing = await User.findOne({ email, tenantId: req.user!.tenantId });

    if (existing) {
      throw new BadRequestError('Email already exists');
    }

    const role = await Role.findOne({ _id: roleId, tenantId: req.user!.tenantId });

    if (!role) {
      throw new BadRequestError('Invalid role');
    }
    assertMayGrant(req, role.permissions);
    await assertInCompany(Employee, req.user!.tenantId, employeeId, 'Employee', { deletedAt: null });

    const passwordHash = await hashPassword(password, config.security.bcryptRounds);

    const user = await User.create({
      tenantId: req.user!.tenantId,
      email,
      passwordHash,
      firstName,
      lastName,
      phone,
      roleId,
      employeeId: employeeId || undefined,
      status: status || 'ACTIVE',
    });

    await AuditLog.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'user',
      entityId: String(user._id),
      newValues: { email, firstName, lastName, roleId },
    });

    const sanitized = await User.findById(user._id).select(SENSITIVE_FIELDS).populate('role');
    res.status(201).json(sanitized);
  },
);

/**
 * @swagger
 * /users/{id}:
 *   put:
 *     tags: [Users]
 *     summary: Update user
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  requirePermissions('users:update'),
  validate([
    body('firstName').optional().trim(),
    body('lastName').optional().trim(),
    body('phone').optional(),
    body('roleId').optional(),
    body('status').optional().isIn(['ACTIVE', 'INACTIVE', 'PENDING', 'SUSPENDED']),
    body('password').optional().isLength({ min: 8 }),
  ]),
  async (req: AuthRequest, res) => {
    const user = await User.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Allowlist: email, tenantId, passwordHash, deletedAt etc. cannot be set here
    const updateData: Record<string, any> = {};
    for (const field of UPDATABLE_FIELDS) {
      if (req.body[field] !== undefined) updateData[field] = req.body[field];
    }

    if (updateData.roleId !== undefined && String(updateData.roleId) !== String(user.roleId)) {
      await assertInCompany(Role, req.user!.tenantId, updateData.roleId || 'none', 'Role');
      const role = await Role.findById(updateData.roleId).select('permissions').lean();
      assertMayGrant(req, role!.permissions);
    }
    if (updateData.employeeId === '') updateData.employeeId = null;
    await assertInCompany(Employee, req.user!.tenantId, updateData.employeeId, 'Employee', { deletedAt: null });

    if (req.body.password) {
      updateData.passwordHash = await hashPassword(req.body.password, config.security.bcryptRounds);
      updateData.passwordChangedAt = new Date();
    }

    const oldValues = {
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      roleId: user.roleId,
      employeeId: user.employeeId,
      status: user.status,
    };

    const updated = await User.findByIdAndUpdate(req.params.id, updateData, { new: true, runValidators: true })
      .select(SENSITIVE_FIELDS)
      .populate('role');

    // A new password, or an account that is no longer active, signs the person out everywhere.
    if (updateData.passwordHash || (updateData.status && updateData.status !== 'ACTIVE')) await endAllSessions(user._id);

    await AuditLog.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'user',
      entityId: String(user._id),
      oldValues,
      // Never record password material in the audit trail
      newValues: Object.fromEntries(Object.entries(updateData).filter(([k]) => !['passwordHash', 'passwordChangedAt'].includes(k))),
    });

    res.json(updated);
  },
);

/**
 * @swagger
 * /users/{id}:
 *   delete:
 *     tags: [Users]
 *     summary: Delete user (soft delete)
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', requirePermissions('users:delete'), async (req: AuthRequest, res) => {
  const user = await User.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
    deletedAt: null,
  });

  if (!user) {
    throw new NotFoundError('User not found');
  }

  // The address is freed, so the same person can be added again later.
  await User.updateOne({ _id: user._id }, { deletedAt: new Date(), email: archivedEmail(user.email, user._id) });

  await endAllSessions(user._id);

  await AuditLog.create({
    tenantId: req.user!.tenantId,
    userId: req.user!.id,
    action: 'DELETE',
    entityType: 'user',
    entityId: String(user._id),
  });

  res.json({ message: 'User deleted successfully' });
});

/**
 * @swagger
 * /users/{id}/status:
 *   patch:
 *     tags: [Users]
 *     summary: Update user status
 *     security:
 *       - bearerAuth: []
 */
router.patch(
  '/:id/status',
  requirePermissions('users:update'),
  validate([body('status').isIn(['ACTIVE', 'INACTIVE', 'PENDING', 'SUSPENDED'])]),
  async (req: AuthRequest, res) => {
    const user = await User.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { status: req.body.status },
      { new: true },
    ).select('email status');
    if (req.body.status !== 'ACTIVE') await endAllSessions(user._id);

    res.json({ id: String(updated?._id), email: updated?.email, status: updated?.status });
  },
);

export default router;
