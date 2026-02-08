"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const database_1 = require("../config/database");
const validate_1 = require("../middleware/validate");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
/**
 * @swagger
 * /tenants:
 *   get:
 *     tags: [Tenants]
 *     summary: List all tenants (super admin only)
 *     security:
 *       - bearerAuth: []
 */
router.get('/', (0, auth_1.requirePermissions)('tenants:read'), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const result = await (0, database_1.paginate)(database_1.prisma.tenant, {
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        include: {
            _count: { select: { users: true, employees: true } },
        },
    }, page, limit);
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
router.get('/current', async (req, res) => {
    const tenant = await database_1.prisma.tenant.findUnique({
        where: { id: req.user.tenantId },
        include: {
            _count: { select: { users: true, employees: true, departments: true } },
        },
    });
    if (!tenant) {
        throw new errorHandler_1.NotFoundError('Tenant not found');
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
router.get('/:id', (0, auth_1.requirePermissions)('tenants:read'), async (req, res) => {
    const tenant = await database_1.prisma.tenant.findFirst({
        where: {
            id: req.params.id,
            deletedAt: null,
        },
        include: {
            _count: { select: { users: true, employees: true, departments: true } },
        },
    });
    if (!tenant) {
        throw new errorHandler_1.NotFoundError('Tenant not found');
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
router.post('/', (0, auth_1.requirePermissions)('tenants:create'), (0, validate_1.validate)([
    (0, express_validator_1.body)('name').notEmpty().trim(),
    (0, express_validator_1.body)('slug').notEmpty().trim().toLowerCase(),
    (0, express_validator_1.body)('domain').optional().trim(),
    (0, express_validator_1.body)('subscriptionTier').optional().isIn(['STARTER', 'PROFESSIONAL', 'ENTERPRISE', 'UNLIMITED']),
]), async (req, res) => {
    const { name, slug, domain, subscriptionTier, settings, maxEmployees, maxAdmins, billingEmail } = req.body;
    // Check unique slug
    const existingSlug = await database_1.prisma.tenant.findUnique({ where: { slug } });
    if (existingSlug) {
        throw new errorHandler_1.BadRequestError('Slug already exists');
    }
    // Check unique domain if provided
    if (domain) {
        const existingDomain = await database_1.prisma.tenant.findUnique({ where: { domain } });
        if (existingDomain) {
            throw new errorHandler_1.BadRequestError('Domain already exists');
        }
    }
    const tenant = await database_1.prisma.tenant.create({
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
    await database_1.prisma.role.createMany({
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
});
/**
 * @swagger
 * /tenants/{id}:
 *   put:
 *     tags: [Tenants]
 *     summary: Update tenant
 *     security:
 *       - bearerAuth: []
 */
router.put('/:id', (0, auth_1.requirePermissions)('tenants:update'), (0, validate_1.validate)([
    (0, express_validator_1.body)('name').optional().trim(),
    (0, express_validator_1.body)('logo').optional(),
    (0, express_validator_1.body)('settings').optional(),
]), async (req, res) => {
    const tenant = await database_1.prisma.tenant.findFirst({
        where: { id: req.params.id, deletedAt: null },
    });
    if (!tenant) {
        throw new errorHandler_1.NotFoundError('Tenant not found');
    }
    const updateData = { ...req.body };
    delete updateData.slug; // Don't allow slug change
    delete updateData.subscriptionTier; // Handled separately
    const updated = await database_1.prisma.tenant.update({
        where: { id: req.params.id },
        data: updateData,
    });
    res.json(updated);
});
/**
 * @swagger
 * /tenants/current/settings:
 *   put:
 *     tags: [Tenants]
 *     summary: Update current tenant settings
 *     security:
 *       - bearerAuth: []
 */
router.put('/current/settings', (0, auth_1.requirePermissions)('tenants:update'), async (req, res) => {
    const updated = await database_1.prisma.tenant.update({
        where: { id: req.user.tenantId },
        data: { settings: req.body },
    });
    res.json(updated.settings);
});
/**
 * @swagger
 * /tenants/current/roles:
 *   get:
 *     tags: [Tenants]
 *     summary: Get current tenant roles
 *     security:
 *       - bearerAuth: []
 */
router.get('/current/roles', async (req, res) => {
    const roles = await database_1.prisma.role.findMany({
        where: { tenantId: req.user.tenantId },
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
router.post('/current/roles', (0, auth_1.requirePermissions)('roles:create'), (0, validate_1.validate)([
    (0, express_validator_1.body)('name').notEmpty().trim(),
    (0, express_validator_1.body)('description').optional(),
    (0, express_validator_1.body)('permissions').isArray(),
]), async (req, res) => {
    const { name, description, permissions } = req.body;
    // Check unique name
    const existing = await database_1.prisma.role.findFirst({
        where: { name, tenantId: req.user.tenantId },
    });
    if (existing) {
        throw new errorHandler_1.BadRequestError('Role name already exists');
    }
    const role = await database_1.prisma.role.create({
        data: {
            tenantId: req.user.tenantId,
            name,
            description,
            permissions,
            isSystem: false,
        },
    });
    res.status(201).json(role);
});
/**
 * @swagger
 * /tenants/current/roles/{id}:
 *   put:
 *     tags: [Tenants]
 *     summary: Update role
 *     security:
 *       - bearerAuth: []
 */
router.put('/current/roles/:id', (0, auth_1.requirePermissions)('roles:update'), async (req, res) => {
    const role = await database_1.prisma.role.findFirst({
        where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!role) {
        throw new errorHandler_1.NotFoundError('Role not found');
    }
    if (role.isSystem && req.body.name && req.body.name !== role.name) {
        throw new errorHandler_1.BadRequestError('Cannot rename system role');
    }
    const updated = await database_1.prisma.role.update({
        where: { id: req.params.id },
        data: {
            name: req.body.name,
            description: req.body.description,
            permissions: req.body.permissions,
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /tenants/current/roles/{id}:
 *   delete:
 *     tags: [Tenants]
 *     summary: Delete role
 *     security:
 *       - bearerAuth: []
 */
router.delete('/current/roles/:id', (0, auth_1.requirePermissions)('roles:delete'), async (req, res) => {
    const role = await database_1.prisma.role.findFirst({
        where: { id: req.params.id, tenantId: req.user.tenantId },
        include: { _count: { select: { users: true } } },
    });
    if (!role) {
        throw new errorHandler_1.NotFoundError('Role not found');
    }
    if (role.isSystem) {
        throw new errorHandler_1.BadRequestError('Cannot delete system role');
    }
    if (role._count.users > 0) {
        throw new errorHandler_1.BadRequestError('Cannot delete role with assigned users');
    }
    await database_1.prisma.role.delete({ where: { id: req.params.id } });
    res.json({ message: 'Role deleted successfully' });
});
exports.default = router;
//# sourceMappingURL=tenants.routes.js.map