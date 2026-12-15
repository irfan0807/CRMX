import { Router } from 'express';
import { body } from 'express-validator';
import { Tenant, Role, User, Employee, Department } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';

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
router.get('/', requirePermissions('tenants:read'), async (req: AuthRequest, res) => {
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
router.get('/:id', requirePermissions('tenants:read'), async (req: AuthRequest, res) => {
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
  requirePermissions('tenants:create'),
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

    // Create default roles
    await Role.insertMany([
      { tenantId: tenant._id, name: 'Admin', permissions: ['*'], isSystem: true },
      {
        tenantId: tenant._id,
        name: 'HR Manager',
        permissions: [
          'employees:*',
          'departments:*',
          'attendance:*',
          'leaves:*',
          'payroll:read',
          'performance:*',
          'documents:*',
          'reports:*',
        ],
        isSystem: true,
      },
      {
        tenantId: tenant._id,
        name: 'Manager',
        permissions: [
          'employees:read',
          'departments:read',
          'attendance:read',
          'leaves:*',
          'performance:*',
          'reports:read',
        ],
        isSystem: true,
      },
      {
        tenantId: tenant._id,
        name: 'Employee',
        permissions: ['read:self', 'update:self', 'leaves:create'],
        isSystem: true,
      },
    ]);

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
  requirePermissions('tenants:update'),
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

    const updated = await Tenant.findByIdAndUpdate(
      req.params.id,
      pick(req.body, TENANT_UPDATABLE_FIELDS),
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
router.put(
  '/current/settings',
  requirePermissions('tenants:update'),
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
