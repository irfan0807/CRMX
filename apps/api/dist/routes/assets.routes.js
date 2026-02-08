"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const database_1 = require("../config/database");
const validate_1 = require("../middleware/validate");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const library_1 = require("@prisma/client/runtime/library");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
// ============ Asset Categories ============
/**
 * @swagger
 * /assets/categories:
 *   get:
 *     tags: [Assets]
 *     summary: List asset categories
 *     security:
 *       - bearerAuth: []
 */
router.get('/categories', async (req, res) => {
    const categories = await database_1.prisma.assetCategory.findMany({
        where: {
            tenantId: req.user.tenantId,
            isActive: true,
        },
        orderBy: { name: 'asc' },
        include: {
            _count: { select: { assets: true } },
        },
    });
    res.json(categories);
});
/**
 * @swagger
 * /assets/categories:
 *   post:
 *     tags: [Assets]
 *     summary: Create asset category
 *     security:
 *       - bearerAuth: []
 */
router.post('/categories', (0, auth_1.requirePermissions)('assets:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('name').notEmpty().trim(),
    (0, express_validator_1.body)('code').notEmpty().trim(),
]), async (req, res) => {
    const { name, code, description, depreciationRate, usefulLife, icon } = req.body;
    const existing = await database_1.prisma.assetCategory.findFirst({
        where: { code, tenantId: req.user.tenantId },
    });
    if (existing) {
        throw new errorHandler_1.BadRequestError('Asset category code already exists');
    }
    const category = await database_1.prisma.assetCategory.create({
        data: {
            tenantId: req.user.tenantId,
            name,
            code,
            description,
            depreciationRate: depreciationRate ? new library_1.Decimal(depreciationRate) : null,
            usefulLife,
            icon,
            isActive: true,
        },
    });
    res.status(201).json(category);
});
// ============ Assets ============
/**
 * @swagger
 * /assets:
 *   get:
 *     tags: [Assets]
 *     summary: List assets
 *     security:
 *       - bearerAuth: []
 */
router.get('/', (0, auth_1.requirePermissions)('assets:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const { categoryId, status, assignedTo, locationId, search } = req.query;
    const where = {
        tenantId: req.user.tenantId,
    };
    if (categoryId)
        where.categoryId = categoryId;
    if (status)
        where.status = status;
    if (assignedTo)
        where.assignedToId = assignedTo;
    if (locationId)
        where.locationId = locationId;
    if (search) {
        where.OR = [
            { name: { contains: search, mode: 'insensitive' } },
            { assetTag: { contains: search, mode: 'insensitive' } },
            { serialNumber: { contains: search, mode: 'insensitive' } },
        ];
    }
    const result = await (0, database_1.paginate)(database_1.prisma.asset, {
        where,
        orderBy: { createdAt: 'desc' },
        include: {
            category: { select: { id: true, name: true, icon: true } },
            assignedTo: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    avatar: true,
                    department: { select: { name: true } },
                },
            },
            location: { select: { id: true, name: true } },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /assets/my:
 *   get:
 *     tags: [Assets]
 *     summary: Get my assigned assets
 *     security:
 *       - bearerAuth: []
 */
router.get('/my', async (req, res) => {
    if (!req.user.employeeId) {
        throw new errorHandler_1.BadRequestError('No employee profile linked');
    }
    const assets = await database_1.prisma.asset.findMany({
        where: {
            assignedToId: req.user.employeeId,
            status: { in: ['ASSIGNED', 'IN_USE'] },
        },
        include: {
            category: { select: { name: true, icon: true } },
        },
        orderBy: { assignedAt: 'desc' },
    });
    res.json(assets);
});
/**
 * @swagger
 * /assets/{id}:
 *   get:
 *     tags: [Assets]
 *     summary: Get asset by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', (0, auth_1.requirePermissions)('assets:read'), async (req, res) => {
    const asset = await database_1.prisma.asset.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
        include: {
            category: true,
            assignedTo: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                    employeeNumber: true,
                    department: { select: { name: true } },
                },
            },
            location: true,
        },
    });
    if (!asset) {
        throw new errorHandler_1.NotFoundError('Asset not found');
    }
    res.json(asset);
});
/**
 * @swagger
 * /assets:
 *   post:
 *     tags: [Assets]
 *     summary: Create asset
 *     security:
 *       - bearerAuth: []
 */
router.post('/', (0, auth_1.requirePermissions)('assets:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('name').notEmpty().trim(),
    (0, express_validator_1.body)('assetTag').notEmpty().trim(),
    (0, express_validator_1.body)('categoryId').notEmpty(),
]), async (req, res) => {
    const { name, assetTag, categoryId, serialNumber, manufacturer, model, description, purchaseDate, purchasePrice, warrantyExpiry, locationId, specifications, } = req.body;
    // Check asset tag uniqueness
    const existing = await database_1.prisma.asset.findFirst({
        where: { assetTag, tenantId: req.user.tenantId },
    });
    if (existing) {
        throw new errorHandler_1.BadRequestError('Asset tag already exists');
    }
    const asset = await database_1.prisma.asset.create({
        data: {
            tenantId: req.user.tenantId,
            name,
            assetTag,
            categoryId,
            serialNumber,
            manufacturer,
            model,
            description,
            purchaseDate: purchaseDate ? new Date(purchaseDate) : null,
            purchasePrice: purchasePrice ? new library_1.Decimal(purchasePrice) : null,
            currentValue: purchasePrice ? new library_1.Decimal(purchasePrice) : null,
            warrantyExpiry: warrantyExpiry ? new Date(warrantyExpiry) : null,
            locationId,
            specifications: specifications || {},
            status: 'AVAILABLE',
        },
        include: {
            category: { select: { name: true } },
        },
    });
    // Create audit log
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'CREATE',
            entityType: 'asset',
            entityId: asset.id,
            newValues: { name, assetTag, categoryId },
            ipAddress: req.ip,
            userAgent: req.get('user-agent'),
        },
    });
    res.status(201).json(asset);
});
/**
 * @swagger
 * /assets/{id}:
 *   put:
 *     tags: [Assets]
 *     summary: Update asset
 *     security:
 *       - bearerAuth: []
 */
router.put('/:id', (0, auth_1.requirePermissions)('assets:manage'), async (req, res) => {
    const asset = await database_1.prisma.asset.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
    });
    if (!asset) {
        throw new errorHandler_1.NotFoundError('Asset not found');
    }
    const { name, serialNumber, manufacturer, model, description, purchaseDate, purchasePrice, currentValue, warrantyExpiry, locationId, specifications, status, condition, } = req.body;
    const oldValues = {
        name: asset.name,
        status: asset.status,
        locationId: asset.locationId,
    };
    const updated = await database_1.prisma.asset.update({
        where: { id: req.params.id },
        data: {
            name,
            serialNumber,
            manufacturer,
            model,
            description,
            purchaseDate: purchaseDate ? new Date(purchaseDate) : undefined,
            purchasePrice: purchasePrice ? new library_1.Decimal(purchasePrice) : undefined,
            currentValue: currentValue ? new library_1.Decimal(currentValue) : undefined,
            warrantyExpiry: warrantyExpiry ? new Date(warrantyExpiry) : undefined,
            locationId,
            specifications,
            status,
            condition,
            updatedAt: new Date(),
        },
        include: {
            category: { select: { name: true } },
            assignedTo: {
                select: { firstName: true, lastName: true },
            },
        },
    });
    // Create audit log
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'UPDATE',
            entityType: 'asset',
            entityId: asset.id,
            oldValues,
            newValues: { name, status, locationId },
            ipAddress: req.ip,
            userAgent: req.get('user-agent'),
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /assets/{id}/assign:
 *   post:
 *     tags: [Assets]
 *     summary: Assign asset to employee
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/assign', (0, auth_1.requirePermissions)('assets:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('employeeId').notEmpty(),
]), async (req, res) => {
    const asset = await database_1.prisma.asset.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
    });
    if (!asset) {
        throw new errorHandler_1.NotFoundError('Asset not found');
    }
    if (asset.status === 'ASSIGNED' || asset.status === 'IN_USE') {
        throw new errorHandler_1.BadRequestError('Asset is already assigned');
    }
    const { employeeId, notes } = req.body;
    // Verify employee
    const employee = await database_1.prisma.employee.findFirst({
        where: { id: employeeId, tenantId: req.user.tenantId },
    });
    if (!employee) {
        throw new errorHandler_1.NotFoundError('Employee not found');
    }
    const updated = await database_1.prisma.asset.update({
        where: { id: req.params.id },
        data: {
            assignedToId: employeeId,
            assignedAt: new Date(),
            status: 'ASSIGNED',
            assignmentHistory: {
                push: {
                    employeeId,
                    employeeName: `${employee.firstName} ${employee.lastName}`,
                    assignedAt: new Date().toISOString(),
                    assignedBy: req.user.id,
                    notes,
                },
            },
        },
        include: {
            assignedTo: {
                select: { firstName: true, lastName: true, email: true },
            },
        },
    });
    // Notify employee
    const user = await database_1.prisma.user.findFirst({
        where: { employeeId },
    });
    if (user) {
        await database_1.prisma.notification.create({
            data: {
                tenantId: req.user.tenantId,
                userId: user.id,
                type: 'ASSET_ASSIGNED',
                title: 'Asset Assigned',
                message: `You have been assigned: ${asset.name} (${asset.assetTag})`,
                entityType: 'asset',
                entityId: asset.id,
                channels: ['in_app', 'email'],
            },
        });
    }
    res.json(updated);
});
/**
 * @swagger
 * /assets/{id}/unassign:
 *   post:
 *     tags: [Assets]
 *     summary: Unassign asset from employee
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/unassign', (0, auth_1.requirePermissions)('assets:manage'), (0, validate_1.validate)([(0, express_validator_1.body)('reason').optional()]), async (req, res) => {
    const asset = await database_1.prisma.asset.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
        include: {
            assignedTo: true,
        },
    });
    if (!asset) {
        throw new errorHandler_1.NotFoundError('Asset not found');
    }
    if (!asset.assignedToId) {
        throw new errorHandler_1.BadRequestError('Asset is not assigned');
    }
    const history = asset.assignmentHistory || [];
    const lastAssignment = history[history.length - 1];
    if (lastAssignment) {
        lastAssignment.returnedAt = new Date().toISOString();
        lastAssignment.returnedBy = req.user.id;
        lastAssignment.returnReason = req.body.reason;
    }
    const updated = await database_1.prisma.asset.update({
        where: { id: req.params.id },
        data: {
            assignedToId: null,
            assignedAt: null,
            status: 'AVAILABLE',
            assignmentHistory: history,
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /assets/{id}/maintenance:
 *   post:
 *     tags: [Assets]
 *     summary: Record maintenance
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/maintenance', (0, auth_1.requirePermissions)('assets:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('type').isIn(['REPAIR', 'SERVICE', 'UPGRADE', 'INSPECTION']),
    (0, express_validator_1.body)('description').notEmpty(),
]), async (req, res) => {
    const asset = await database_1.prisma.asset.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
    });
    if (!asset) {
        throw new errorHandler_1.NotFoundError('Asset not found');
    }
    const { type, description, cost, vendor, scheduledDate, completedDate, notes } = req.body;
    const history = asset.maintenanceHistory || [];
    history.push({
        type,
        description,
        cost: cost ? parseFloat(cost) : null,
        vendor,
        scheduledDate,
        completedDate,
        notes,
        recordedBy: req.user.id,
        recordedAt: new Date().toISOString(),
    });
    const updated = await database_1.prisma.asset.update({
        where: { id: req.params.id },
        data: {
            maintenanceHistory: history,
            lastMaintenanceDate: completedDate ? new Date(completedDate) : new Date(),
            status: completedDate ? asset.status : 'MAINTENANCE',
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /assets/{id}/retire:
 *   post:
 *     tags: [Assets]
 *     summary: Retire asset
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/retire', (0, auth_1.requirePermissions)('assets:manage'), (0, validate_1.validate)([(0, express_validator_1.body)('reason').notEmpty()]), async (req, res) => {
    const asset = await database_1.prisma.asset.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
    });
    if (!asset) {
        throw new errorHandler_1.NotFoundError('Asset not found');
    }
    if (asset.assignedToId) {
        throw new errorHandler_1.BadRequestError('Asset must be unassigned before retiring');
    }
    const updated = await database_1.prisma.asset.update({
        where: { id: req.params.id },
        data: {
            status: 'RETIRED',
            retiredAt: new Date(),
            retiredReason: req.body.reason,
        },
    });
    res.json(updated);
});
/**
 * @swagger
 * /assets/stats:
 *   get:
 *     tags: [Assets]
 *     summary: Get asset statistics
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/stats', (0, auth_1.requirePermissions)('assets:read'), async (req, res) => {
    const totalAssets = await database_1.prisma.asset.count({
        where: { tenantId: req.user.tenantId },
    });
    const byStatus = await database_1.prisma.asset.groupBy({
        by: ['status'],
        where: { tenantId: req.user.tenantId },
        _count: true,
    });
    const byCategory = await database_1.prisma.asset.groupBy({
        by: ['categoryId'],
        where: { tenantId: req.user.tenantId },
        _count: true,
        _sum: { currentValue: true },
    });
    const totalValue = await database_1.prisma.asset.aggregate({
        where: {
            tenantId: req.user.tenantId,
            status: { not: 'RETIRED' },
        },
        _sum: { currentValue: true, purchasePrice: true },
    });
    const warrantyExpiring = await database_1.prisma.asset.count({
        where: {
            tenantId: req.user.tenantId,
            status: { not: 'RETIRED' },
            warrantyExpiry: {
                lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                gte: new Date(),
            },
        },
    });
    res.json({
        totalAssets,
        byStatus,
        byCategory,
        totalValue: totalValue._sum,
        warrantyExpiring,
    });
});
exports.default = router;
//# sourceMappingURL=assets.routes.js.map