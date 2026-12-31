import { Router } from 'express';
import { body } from 'express-validator';
import { Tenant, Role, User, Employee, Department, AuditLog, Session } from '@super-crm/database';
import { forgetTenantAccess, seatsInUse } from '../services/tenant-access';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { hashPassword } from '../services/password';
import { authenticate, requirePermissions, requirePlatformAdmin, isPlatformAdmin, hasPermission, AuthRequest } from '../middleware/auth';
import { assertMayGrant } from '../services/role-grants';
import { releaseDeletedEmail } from '../services/deleted-users';
import { config } from '../config';
import { NotFoundError, BadRequestError, ForbiddenError } from '../middleware/errorHandler';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

// Fields a tenant admin may change on their own tenant. Plan, subscription status,
// seat limits and identifiers are managed outside this API and are never accepted here.
const TENANT_UPDATABLE_FIELDS = ['name', 'logo', 'domain', 'settings', 'billingEmail', 'billingAddress'] as const;

// What only the platform owner may change: the plan, its limits, and whether the company can use CRMX.
const PLATFORM_FIELDS = ['subscriptionTier', 'subscriptionStatus', 'maxEmployees', 'maxAdmins', 'isActive'] as const;

// Fields a client may change on a role. isSystem and tenantId are never accepted.
const ROLE_UPDATABLE_FIELDS = ['name', 'description', 'permissions'] as const;

/** A web domain such as acme.co.in: not an email address, a link or a single word. */
const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const domainRule = () => body('domain').optional({ values: 'falsy' }).isString().trim().toLowerCase()
  .matches(DOMAIN_RE).withMessage('Enter a domain such as acme.com, without @ or https://');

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

async function tenantCounts(tenantId: string) {
  const adminRole = await Role.findOne({ tenantId, name: 'Admin' }).select('_id').lean();
  const [users, employees, everEmployed, departments, admins] = await Promise.all([
    User.countDocuments({ tenantId, deletedAt: null }),
    seatsInUse(tenantId), // people still employed: what the plan limit and billing count
    Employee.countDocuments({ tenantId, deletedAt: null }),
    Department.countDocuments({ tenantId, deletedAt: null }),
    adminRole ? User.countDocuments({ tenantId, roleId: adminRole._id, deletedAt: null, status: 'ACTIVE' }) : 0,
  ]);
  return { users, employees, everEmployed, departments, admins };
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
    domainRule(),
    body('subscriptionTier').optional().isIn(['STARTER', 'PROFESSIONAL', 'ENTERPRISE', 'UNLIMITED']),
    body('maxEmployees').optional().isInt({ min: 1 }),
    body('maxAdmins').optional().isInt({ min: 1 }),
  ]),
  async (req: AuthRequest, res) => {
    const { name, slug, subscriptionTier, settings, maxEmployees, maxAdmins, billingEmail, firstAdmin } = req.body;
    if (firstAdmin && (!firstAdmin.email || !firstAdmin.firstName || !firstAdmin.lastName || String(firstAdmin.password || '').length < 8)) {
      throw new BadRequestError('The first admin needs an email, first and last name, and a password of at least 8 characters');
    }

    const domain = req.body.domain || undefined;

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
    const roles = await Role.insertMany(defaultRoles(tenant._id));

    // The company's first administrator, so the customer can sign in and set up the rest themselves.
    let admin: any = null;
    if (firstAdmin) {
      const adminRole = roles.find((r: any) => r.name === 'Admin')!;
      admin = await User.create({
        tenantId: tenant._id,
        email: String(firstAdmin.email).trim().toLowerCase(),
        passwordHash: await hashPassword(firstAdmin.password, config.security.bcryptRounds),
        firstName: firstAdmin.firstName,
        lastName: firstAdmin.lastName,
        roleId: adminRole._id,
        status: 'ACTIVE',
      });
    }
    await AuditLog.create({ tenantId: tenant._id, userId: req.user!.id, action: 'CREATE', entityType: 'tenant', entityId: String(tenant._id), newValues: { name, slug, subscriptionTier: tenant.subscriptionTier, maxEmployees: tenant.maxEmployees, firstAdmin: admin?.email } });

    res.status(201).json({ ...tenant.toObject(), ...(admin ? { firstAdmin: { id: admin._id, email: admin.email } } : {}) });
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
    domainRule(),
    body('settings').optional(),
    body('subscriptionTier').optional().isIn(['STARTER', 'PROFESSIONAL', 'ENTERPRISE', 'UNLIMITED']),
    body('subscriptionStatus').optional().isIn(['ACTIVE', 'PAST_DUE', 'CANCELLED', 'SUSPENDED']),
    body('maxEmployees').optional().isInt({ min: 1 }).toInt(),
    body('maxAdmins').optional().isInt({ min: 1 }).toInt(),
    body('isActive').optional().isBoolean().toBoolean(),
  ]),
  async (req: AuthRequest, res) => {
    const tenant = await Tenant.findOne({ _id: req.params.id, deletedAt: null });

    if (!tenant) {
      throw new NotFoundError('Tenant not found');
    }

    const changes: Record<string, any> = pick(req.body, TENANT_UPDATABLE_FIELDS);
    if (!isPlatformAdmin(req) || !changes.domain) delete changes.domain; // the sign-in domain is set by the platform owner
    if (changes.domain && (await Tenant.exists({ domain: changes.domain, _id: { $ne: tenant._id } }))) {
      throw new BadRequestError('Domain already exists');
    }
    const platformChanges = pick(req.body, PLATFORM_FIELDS);
    if (Object.keys(platformChanges).length) {
      if (!isPlatformAdmin(req)) throw new ForbiddenError('Only the CRMX platform owner can change the plan or switch a company off');
      if (String(tenant._id) === String(req.user!.tenantId) && (platformChanges.isActive === false || ['SUSPENDED', 'CANCELLED'].includes(platformChanges.subscriptionStatus))) {
        throw new BadRequestError("You can't switch off the platform owner's own company");
      }
      if (platformChanges.maxEmployees !== undefined) {
        const inUse = await seatsInUse(String(tenant._id));
        if (platformChanges.maxEmployees < inUse && req.body.allowBelowCurrent !== true) {
          throw new BadRequestError(`This company has ${inUse} employees, more than the new limit of ${platformChanges.maxEmployees}. Send allowBelowCurrent: true to set it anyway (no one is removed; new hires are blocked).`);
        }
      }
      Object.assign(changes, platformChanges);
    }

    const updated = await Tenant.findByIdAndUpdate(
      req.params.id,
      changes,
      { new: true, runValidators: true },
    );
    forgetTenantAccess(String(tenant._id));
    if (Object.keys(changes).length) {
      const before: Record<string, any> = {};
      for (const k of Object.keys(changes)) before[k] = (tenant as any)[k];
      await AuditLog.create({ tenantId: tenant._id, userId: req.user!.id, action: 'UPDATE', entityType: 'tenant', entityId: String(tenant._id), oldValues: before, newValues: changes });
    }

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

    const admins = await User.countDocuments({ tenantId: tenant._id, roleId: adminRole._id, deletedAt: null, status: 'ACTIVE' });
    if (admins >= (tenant.maxAdmins || 5)) throw new BadRequestError('Admin limit reached for this tenant');

    const { email, password, firstName, lastName } = req.body;
    await releaseDeletedEmail(tenant._id, email);
    const existing = await User.findOne({ email, tenantId: tenant._id });
    const passwordHash = await hashPassword(password, config.security.bcryptRounds);
    const user = existing
      ? await User.findByIdAndUpdate(existing._id, { roleId: adminRole._id, status: 'ACTIVE', passwordHash }, { new: true })
      : await User.create({ tenantId: tenant._id, email, passwordHash, firstName, lastName, roleId: adminRole._id, status: 'ACTIVE' });

    res.status(201).json({ id: user!._id, email: user!.email, tenantId: tenant._id, role: 'Admin', status: user!.status });
  },
);

// The company's administrators, for the platform owner.
router.get('/:id/admins', requirePlatformAdmin, async (req: AuthRequest, res) => {
  const tenant = await Tenant.findOne({ _id: req.params.id, deletedAt: null });
  if (!tenant) throw new NotFoundError('Tenant not found');
  const adminRole = await Role.findOne({ tenantId: tenant._id, name: 'Admin' });
  const admins = adminRole
    ? await User.find({ tenantId: tenant._id, roleId: adminRole._id, deletedAt: null })
        .select('email firstName lastName status lastLoginAt createdAt').sort({ createdAt: 1 }).lean()
    : [];
  res.json({ data: admins, maxAdmins: tenant.maxAdmins });
});

// Takes admin access away: the account is switched off (its history stays).
router.delete('/:id/admins/:userId', requirePlatformAdmin, async (req: AuthRequest, res) => {
  const tenant = await Tenant.findOne({ _id: req.params.id, deletedAt: null });
  if (!tenant) throw new NotFoundError('Tenant not found');
  const adminRole = await Role.findOne({ tenantId: tenant._id, name: 'Admin' });
  const user = await User.findOne({ _id: req.params.userId, tenantId: tenant._id, roleId: adminRole?._id, deletedAt: null });
  if (!user) throw new NotFoundError('Admin not found in this company');
  if (String(user._id) === String(req.user!.id)) throw new BadRequestError("You can't remove your own access");
  const others = await User.countDocuments({ tenantId: tenant._id, roleId: adminRole!._id, deletedAt: null, status: 'ACTIVE', _id: { $ne: user._id } });
  if (others === 0 && req.query.allowNoAdmin !== 'true') {
    throw new BadRequestError('This is the company\'s last active admin. Add another admin first, or pass allowNoAdmin=true.');
  }
  await User.updateOne({ _id: user._id }, { status: 'INACTIVE' });
  await Session.deleteMany({ userId: user._id });
  await AuditLog.create({ tenantId: tenant._id, userId: req.user!.id, action: 'UPDATE', entityType: 'user', entityId: String(user._id), newValues: { status: 'INACTIVE', reason: 'admin access removed by platform owner' } });
  res.json({ id: user._id, email: user.email, status: 'INACTIVE' });
});

// Company details and regional preferences a company admin may change. Anything else in the body is ignored,
// and only the keys sent are changed, so one tab's save never wipes another tab's settings.
const TEXT_SETTINGS = ['legalName', 'registrationNumber', 'gstin', 'pan', 'industry', 'website', 'phone', 'email'] as const;
const ADDRESS_FIELDS = ['line1', 'line2', 'city', 'state', 'country', 'postalCode'] as const;
const CHOICE_SETTINGS: Record<string, string[]> = {
  dateFormat: ['DD-MM-YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY'],
  timeFormat: ['12h', '24h'],
  language: ['en', 'hi'],
  theme: ['light', 'dark', 'system'],
  fiscalYearStart: ['01', '04'],
};
const isTimeZone = (z: unknown) => {
  if (typeof z !== 'string' || !z) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; }
};
const clean = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);

router.put(
  '/current/settings',
  requirePermissions('settings:update'),
  validate([body('name').optional().isString().trim().isLength({ min: 2, max: 120 })]),
  async (req: AuthRequest, res) => {
    const set: Record<string, unknown> = {};
    const b = req.body || {};
    for (const k of TEXT_SETTINGS) if (b[k] !== undefined) set[`settings.${k}`] = clean(b[k]);
    for (const [k, allowed] of Object.entries(CHOICE_SETTINGS)) {
      if (b[k] === undefined) continue;
      if (!allowed.includes(String(b[k]))) throw new BadRequestError(`${k} must be one of ${allowed.join(', ')}`);
      set[`settings.${k}`] = String(b[k]);
    }
    if (b.timezone !== undefined) {
      if (!isTimeZone(b.timezone)) throw new BadRequestError('Unknown time zone');
      set['settings.timezone'] = b.timezone;
    }
    if (b.address !== undefined && typeof b.address === 'object' && b.address) {
      for (const f of ADDRESS_FIELDS) if (b.address[f] !== undefined) set[`settings.address.${f}`] = clean(b.address[f]);
    }
    if (b.name !== undefined) set.name = clean(b.name, 120);

    const updated = Object.keys(set).length
      ? await Tenant.findByIdAndUpdate(req.user!.tenantId, { $set: set }, { new: true })
      : await Tenant.findById(req.user!.tenantId);

    res.json({ name: updated?.name, settings: updated?.settings });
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
    { $match: { tenantId: req.user!.tenantId, deletedAt: null } },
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
    assertMayGrant(req, permissions);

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

    assertMayGrant(req, req.body.permissions);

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

    const assignedUsers = await User.countDocuments({ roleId: role._id, deletedAt: null });
    if (assignedUsers > 0) {
      throw new BadRequestError('Cannot delete role with assigned users');
    }

    await Role.deleteOne({ _id: role._id });

    res.json({ message: 'Role deleted successfully' });
  },
);

export default router;
