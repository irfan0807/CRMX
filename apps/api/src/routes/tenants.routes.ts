import { Router } from 'express';
import { body, query } from 'express-validator';
import { prisma, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';

const router = Router();

router.use(authenticate);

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

  const result = await paginate(
    prisma.tenant,
    {
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { users: true, employees: true } },
      },
    },
    page,
    limit,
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
  const tenant = await prisma.tenant.findUnique({
    where: { id: req.user!.tenantId },
    include: {
      _count: { select: { users: true, employees: true, departments: true } },
    },
  });

  if (!tenant) {
    throw new NotFoundError('Tenant not found');
  }

  res.json(tenant);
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
  const tenant = await prisma.tenant.findFirst({
    where: {
      id: req.params.id,
      deletedAt: null,
    },
    include: {
      _count: { select: { users: true, employees: true, departments: true } },
    },
  });

  if (!tenant) {
    throw new NotFoundError('Tenant not found');
  }

  res.json(tenant);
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

    // Check unique slug
    const existingSlug = await prisma.tenant.findUnique({ where: { slug } });
    if (existingSlug) {
      throw new BadRequestError('Slug already exists');
    }

    // Check unique domain if provided
    if (domain) {
      const existingDomain = await prisma.tenant.findUnique({ where: { domain } });
      if (existingDomain) {
        throw new BadRequestError('Domain already exists');
      }
    }

    const tenant = await prisma.tenant.create({
      data: {
        name,
        slug,
        domain,
        subscriptionTier: subscriptionTier || 'STARTER',
        subscriptionStatus: 'ACTIVE',
        settings: settings || {},
        maxEmployees: maxEmployees || 50,
        maxAdmins: maxAdmins || 5,
        billingEmail,
      },
    });

    // Create default roles
    await prisma.role.createMany({
      data: [
        {
          tenantId: tenant.id,
          name: 'Admin',
          permissions: ['*'],
          isSystem: true,
        },
        {
          tenantId: tenant.id,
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
          tenantId: tenant.id,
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
          tenantId: tenant.id,
          name: 'Employee',
          permissions: ['read:self', 'update:self', 'leaves:create'],
          isSystem: true,
        },
      ],
    });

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
    const tenant = await prisma.tenant.findFirst({
      where: { id: req.params.id, deletedAt: null },
    });

    if (!tenant) {
      throw new NotFoundError('Tenant not found');
    }

    const updateData = { ...req.body };
    delete updateData.slug; // Don't allow slug change
    delete updateData.subscriptionTier; // Handled separately

    const updated = await prisma.tenant.update({
      where: { id: req.params.id },
      data: updateData,
    });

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
    const updated = await prisma.tenant.update({
      where: { id: req.user!.tenantId },
      data: { settings: req.body },
    });

    res.json(updated.settings);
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
  const roles = await prisma.role.findMany({
    where: { tenantId: req.user!.tenantId },
    include: {
      _count: { select: { users: true } },
    },
    orderBy: { name: 'asc' },
  });

  res.json(roles);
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

    // Check unique name
    const existing = await prisma.role.findFirst({
      where: { name, tenantId: req.user!.tenantId },
    });

    if (existing) {
      throw new BadRequestError('Role name already exists');
    }

    const role = await prisma.role.create({
      data: {
        tenantId: req.user!.tenantId,
        name,
        description,
        permissions,
        isSystem: false,
      },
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
    const role = await prisma.role.findFirst({
      where: { id: req.params.id, tenantId: req.user!.tenantId },
    });

    if (!role) {
      throw new NotFoundError('Role not found');
    }

    if (role.isSystem && req.body.name && req.body.name !== role.name) {
      throw new BadRequestError('Cannot rename system role');
    }

    const updated = await prisma.role.update({
      where: { id: req.params.id },
      data: {
        name: req.body.name,
        description: req.body.description,
        permissions: req.body.permissions,
      },
    });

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
    const role = await prisma.role.findFirst({
      where: { id: req.params.id, tenantId: req.user!.tenantId },
      include: { _count: { select: { users: true } } },
    });

    if (!role) {
      throw new NotFoundError('Role not found');
    }

    if (role.isSystem) {
      throw new BadRequestError('Cannot delete system role');
    }

    if (role._count.users > 0) {
      throw new BadRequestError('Cannot delete role with assigned users');
    }

    await prisma.role.delete({ where: { id: req.params.id } });

    res.json({ message: 'Role deleted successfully' });
  },
);

export default router;
