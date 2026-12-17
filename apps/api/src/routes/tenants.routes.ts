import { Router } from 'express';
import { body } from 'express-validator';
import { Tenant, Role, User, Employee, Department } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { hashPassword, verifyPassword } from '../services/password';
import { authenticate, requirePermissions, requirePlatformAdmin, isPlatformAdmin, hasPermission, AuthRequest } from '../middleware/auth';
import { config } from '../config';
import { NotFoundError, BadRequestError, ForbiddenError } from '../middleware/errorHandler';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

// Fields a tenant admin may change on their own tenant. Plan, subscription status,
// seat limits and identifiers are managed outside this API and are never accepted here.
const TENANT_UPDATABLE_FIELDS = ['name', 'logo', 'domain', 'settings', 'billingEmail', 'billingAddress'] as const;

// Fields a client may change on a role. isSystem and tenantId are never accepted.
const ROLE_UPDATABLE_FIELDS = ['name', 'description', 'permissions'] as const;

/** Picks only the allowed keys from a request body. */
function pick(source: Record<string, any>, fields: readonly string[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const f of fields) {
    if (source[f] !== undefined) out[f] = source[f];
  }
  return out;
}

function defaultRoles(tenantId: any) {
  return [
    { tenantId, name: 'Admin', permissions: ['*'], isSystem: true },
    {
      tenantId,
      name: 'HR Manager',
      permissions: [
        'employees:read', 'employees:write', 'departments:read', 'departments:write',
        'attendance:read', 'attendance:write', 'attendance:approve',
        'leaves:read', 'leaves:write', 'leaves:approve', 'leaves:manage',
        'payroll:read', 'performance:read', 'performance:write', 'performance:manage',
        'documents:read', 'documents:write', 'documents:manage', 'analytics:read', 'reports:read',
        'announcements:manage', 'holidays:manage',
      ],
      isSystem: true,
    },
    {
      tenantId,
      name: 'Manager',
      permissions: [
        'employees:read', 'departments:read', 'attendance:read', 'leaves:read', 'leaves:approve',
        'performance:read', 'performance:write', 'reports:read',
      ],
      isSystem: true,
    },
    { tenantId, name: 'Employee', permissions: ['read:self', 'update:self', 'leaves:create'], isSystem: true },
  ];
}

/** A customer admin may not hand any role the platform owner's tenant permissions. */
function assertNoPlatformPermissions(req: AuthRequest, permissions: unknown) {
  if (Array.isArray(permissions) && permissions.some((p) => String(p).startsWith('tenants:')) && !isPlatformAdmin(req)) {
    throw new ForbiddenError('Tenant permissions can only be granted by the platform owner');
  }
}

async function tenantCounts(tenantId: string) {
  const [users, employees, departments] = await Promise.all([
    User.countDocuments({ tenantId }),
    Employee.countDocuments({ tenantId }),
    Department.countDocuments({ tenantId }),
  ]);
  return { users, employees, departments };
}

/**
 * @swagger
 * /tenants:
 *   get:
 *     tags: [Tenants]
 *     summary: List all tenants (super admin only)
 *     security:
 *       - bearerAuth: []
 */
router.get('/', requirePlatformAdmin, async (req: AuthRequest, res) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;

  const result = await paginate(Tenant, { deletedAt: null }, page, limit, { sort: { createdAt: -1 } });

  result.data = await Promise.all(
    result.data.map(async (t: any) => ({
      ...t.toObject(),
      _count: await tenantCounts(String(t._id)),
    })),
  );

  res.json(result);
});

/**
 * @swagger
 * /tenants/current:
 *   get:
 *     tags: [Tenants]
 *     summary: Get current tenant details
 *     security:
 *       - bearerAuth: []
 */
router.get('/current', async (req: AuthRequest, res) => {
  const tenant = await Tenant.findById(req.user!.tenantId);

  if (!tenant) {
    throw new NotFoundError('Tenant not found');
  }

  res.json({ ...tenant.toObject(), _count: await tenantCounts(req.user!.tenantId) });
});

/**
 * @swagger
 * /tenants/{id}:
 *   get:
 *     tags: [Tenants]
 *     summary: Get tenant by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', requirePlatformAdmin, async (req: AuthRequest, res) => {
  const tenant = await Tenant.findOne({ _id: req.params.id, deletedAt: null });

  if (!tenant) {
    throw new NotFoundError('Tenant not found');
  }

  res.json({ ...tenant.toObject(), _count: await tenantCounts(req.params.id) });
});

/**
 * @swagger
 * /tenants:
 *   post:
 *     tags: [Tenants]
 *     summary: Create new tenant
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  requirePlatformAdmin,
  validate([
    body('name').notEmpty().trim(),
    body('slug').notEmpty().trim().toLowerCase(),
    body('domain').optional().trim(),
    body('subscriptionTier').optional().isIn(['STARTER', 'PROFESSIONAL', 'ENTERPRISE', 'UNLIMITED']),
  ]),
  async (req: AuthRequest, res) => {
    const { name, slug, domain, subscriptionTier, settings, maxEmployees, maxAdmins, billingEmail } = req.body;

    const existingSlug = await Tenant.findOne({ slug });
    if (existingSlug) {
      throw new BadRequestError('Slug already exists');
    }

    if (domain) {
      const existingDomain = await Tenant.findOne({ domain });
      if (existingDomain) {
        throw new BadRequestError('Domain already exists');
      }
    }

    const tenant = await Tenant.create({
      name,
      slug,
      domain,
      subscriptionTier: subscriptionTier || 'STARTER',
      subscriptionStatus: 'ACTIVE',
      settings: settings || {},
      maxEmployees: maxEmployees || 50,
      maxAdmins: maxAdmins || 5,
      billingEmail,
    });

    // Create default roles. Permission names must be ones the permission check understands
    // (resource:read / write / approve / manage), or the role silently grants nothing.
    await Role.insertMany(defaultRoles(tenant._id));

    res.status(201).json(tenant);
  },
);

/**
 * @swagger
 * /tenants/{id}:
 *   put:
 *     tags: [Tenants]
 *     summary: Update tenant
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  // The platform owner can edit any company; a company admin only their own name, logo and settings.
  (req: AuthRequest, _res: any, next: any) => {
    if (isPlatformAdmin(req)) return next();
    if (req.params.id === String(req.user!.tenantId) && hasPermission(req, 'settings:update')) return next();
    next(new ForbiddenError('You can only edit your own company'));
  },
  validate([
    body('name').optional().trim(),
    body('logo').optional(),
    body('settings').optional(),
  ]),
  async (req: AuthRequest, res) => {
    const tenant = await Tenant.findOne({ _id: req.params.id, deletedAt: null });

    if (!tenant) {
      throw new NotFoundError('Tenant not found');
    }

    const changes: Record<string, any> = pick(req.body, TENANT_UPDATABLE_FIELDS);
    if (!isPlatformAdmin(req)) delete changes.domain; // the sign-in domain is set by the platform owner

    const updated = await Tenant.findByIdAndUpdate(
      req.params.id,
      changes,
      { new: true, runValidators: true },
    );

    res.json(updated);
  },
);

/**
 * @swagger
 * /tenants/current/settings:
 *   put:
 *     tags: [Tenants]
 *     summary: Update current tenant settings
 *     security:
 *       - bearerAuth: []
 */
/**
 * Creates the first administrator of a customer company (or another admin later), so a new
 * tenant can be onboarded without touching the database. Platform owner only.
 */
router.post(
  '/:id/admins',
  requirePlatformAdmin,
  validate([
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 8 }),
    body('firstName').notEmpty().trim(),
    body('lastName').notEmpty().trim(),
  ]),
  async (req: AuthRequest, res) => {
    const tenant = await Tenant.findOne({ _id: req.params.id, deletedAt: null });
    if (!tenant) throw new NotFoundError('Tenant not found');

    const adminRole = await Role.findOne({ tenantId: tenant._id, name: 'Admin' });
    if (!adminRole) throw new BadRequestError('This tenant has no Admin role');

    const admins = await User.countDocuments({ tenantId: tenant._id, roleId: adminRole._id, deletedAt: null });
    if (admins >= (tenant.maxAdmins || 5)) throw new BadRequestError('Admin limit reached for this tenant');

    const { email, password, firstName, lastName } = req.body;
    const existing = await User.findOne({ email, tenantId: tenant._id });
    const passwordHash = await hashPassword(password, config.security.bcryptRounds);
    const user = existing
      ? await User.findByIdAndUpdate(existing._id, { roleId: adminRole._id, status: 'ACTIVE', passwordHash }, { new: true })
      : await User.create({ tenantId: tenant._id, email, passwordHash, firstName, lastName, roleId: adminRole._id, status: 'ACTIVE' });

    res.status(201).json({ id: user!._id, email: user!.email, tenantId: tenant._id, role: 'Admin', status: user!.status });
  },
);

router.put(
  '/current/settings',
  requirePermissions('settings:update'),
  async (req: AuthRequest, res) => {
    const updated = await Tenant.findByIdAndUpdate(
      req.user!.tenantId,
      { settings: req.body },
      { new: true },
    );

    res.json(updated?.settings);
  },
);

/**
 * @swagger
 * /tenants/current/roles:
 *   get:
 *     tags: [Tenants]
 *     summary: Get current tenant roles
 *     security:
 *       - bearerAuth: []
 */
router.get('/current/roles', async (req: AuthRequest, res) => {
  const roles = await Role.find({ tenantId: req.user!.tenantId }).sort({ name: 1 }).lean();

  const userCounts = await User.aggregate([
    { $match: { tenantId: req.user!.tenantId } },
    { $group: { _id: '$roleId', count: { $sum: 1 } } },
  ]);
  const countByRole = new Map(userCounts.map((c) => [String(c._id), c.count]));

  res.json(
    roles.map((r) => ({
      ...r,
      _count: { users: countByRole.get(String(r._id)) ?? 0 },
    })),
  );
});

/**
 * @swagger
 * /tenants/current/roles:
 *   post:
 *     tags: [Tenants]
 *     summary: Create new role
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/current/roles',
  requirePermissions('roles:create'),
  validate([
    body('name').notEmpty().trim(),
    body('description').optional(),
    body('permissions').isArray(),
  ]),
  async (req: AuthRequest, res) => {
    const { name, description, permissions } = req.body;
    assertNoPlatformPermissions(req, permissions);

    const existing = await Role.findOne({ name, tenantId: req.user!.tenantId });

    if (existing) {
      throw new BadRequestError('Role name already exists');
    }

    const role = await Role.create({
      tenantId: req.user!.tenantId,
      name,
      description,
      permissions,
      isSystem: false,
    });

    res.status(201).json(role);
  },
);

/**
 * @swagger
 * /tenants/current/roles/{id}:
 *   put:
 *     tags: [Tenants]
 *     summary: Update role
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/current/roles/:id',
  requirePermissions('roles:update'),
  async (req: AuthRequest, res) => {
    const role = await Role.findOne({ _id: req.params.id, tenantId: req.user!.tenantId });

    if (!role) {
      throw new NotFoundError('Role not found');
    }

    assertNoPlatformPermissions(req, req.body.permissions);

    if (role.isSystem && req.body.name && req.body.name !== role.name) {
      throw new BadRequestError('Cannot rename system role');
    }

    const updated = await Role.findByIdAndUpdate(
      req.params.id,
      pick(req.body, ROLE_UPDATABLE_FIELDS),
      { new: true, runValidators: true },
    );

    res.json(updated);
  },
);

/**
 * @swagger
 * /tenants/current/roles/{id}:
 *   delete:
 *     tags: [Tenants]
 *     summary: Delete role
 *     security:
 *       - bearerAuth: []
 */
router.delete(
  '/current/roles/:id',
  requirePermissions('roles:delete'),
  async (req: AuthRequest, res) => {
    const role = await Role.findOne({ _id: req.params.id, tenantId: req.user!.tenantId });

    if (!role) {
      throw new NotFoundError('Role not found');
    }

    if (role.isSystem) {
      throw new BadRequestError('Cannot delete system role');
    }

    const assignedUsers = await User.countDocuments({ roleId: role._id });
    if (assignedUsers > 0) {
      throw new BadRequestError('Cannot delete role with assigned users');
    }

    await Role.deleteOne({ _id: role._id });

    res.json({ message: 'Role deleted successfully' });
  },
);

export default router;
