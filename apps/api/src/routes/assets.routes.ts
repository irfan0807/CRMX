import { Router } from 'express';
import { body, query } from 'express-validator';
import { prisma, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';
import { Decimal } from '@prisma/client/runtime/library';

const router = Router();

router.use(authenticate);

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
router.get('/categories', async (req: AuthRequest, res) => {
  const categories = await prisma.assetCategory.findMany({
    where: {
      tenantId: req.user!.tenantId,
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
router.post(
  '/categories',
  requirePermissions('assets:manage'),
  validate([
    body('name').notEmpty().trim(),
    body('code').notEmpty().trim(),
  ]),
  async (req: AuthRequest, res) => {
    const { name, code, description, depreciationRate, usefulLife, icon } = req.body;

    const existing = await prisma.assetCategory.findFirst({
      where: { code, tenantId: req.user!.tenantId },
    });

    if (existing) {
      throw new BadRequestError('Asset category code already exists');
    }

    const category = await prisma.assetCategory.create({
      data: {
        tenantId: req.user!.tenantId,
        name,
        code,
        description,
        depreciationRate: depreciationRate ? new Decimal(depreciationRate) : null,
        usefulLife,
        icon,
        isActive: true,
      },
    });

    res.status(201).json(category);
  },
);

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
router.get(
  '/',
  requirePermissions('assets:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { categoryId, status, assignedTo, locationId, search } = req.query;

    const where: any = {
      tenantId: req.user!.tenantId,
    };

    if (categoryId) where.categoryId = categoryId;
    if (status) where.status = status;
    if (assignedTo) where.assignedToId = assignedTo;
    if (locationId) where.locationId = locationId;
    if (search) {
      where.OR = [
        { name: { contains: search as string, mode: 'insensitive' } },
        { assetTag: { contains: search as string, mode: 'insensitive' } },
        { serialNumber: { contains: search as string, mode: 'insensitive' } },
      ];
    }

    const result = await paginate(
      prisma.asset,
      {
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
      },
      page,
      limit,
    );

    res.json(result);
  },
);

/**
 * @swagger
 * /assets/my:
 *   get:
 *     tags: [Assets]
 *     summary: Get my assigned assets
 *     security:
 *       - bearerAuth: []
 */
router.get('/my', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) {
    throw new BadRequestError('No employee profile linked');
  }

  const assets = await prisma.asset.findMany({
    where: {
      assignedToId: req.user!.employeeId,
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
router.get('/:id', requirePermissions('assets:read'), async (req: AuthRequest, res) => {
  const asset = await prisma.asset.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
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
    throw new NotFoundError('Asset not found');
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
router.post(
  '/',
  requirePermissions('assets:manage'),
  validate([
    body('name').notEmpty().trim(),
    body('assetTag').notEmpty().trim(),
    body('categoryId').notEmpty(),
  ]),
  async (req: AuthRequest, res) => {
    const {
      name,
      assetTag,
      categoryId,
      serialNumber,
      manufacturer,
      model,
      description,
      purchaseDate,
      purchasePrice,
      warrantyExpiry,
      locationId,
      specifications,
    } = req.body;

    // Check asset tag uniqueness
    const existing = await prisma.asset.findFirst({
      where: { assetTag, tenantId: req.user!.tenantId },
    });

    if (existing) {
      throw new BadRequestError('Asset tag already exists');
    }

    const asset = await prisma.asset.create({
      data: {
        tenantId: req.user!.tenantId,
        name,
        assetTag,
        categoryId,
        serialNumber,
        manufacturer,
        model,
        description,
        purchaseDate: purchaseDate ? new Date(purchaseDate) : null,
        purchasePrice: purchasePrice ? new Decimal(purchasePrice) : null,
        currentValue: purchasePrice ? new Decimal(purchasePrice) : null,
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
    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
        action: 'CREATE',
        entityType: 'asset',
        entityId: asset.id,
        newValues: { name, assetTag, categoryId },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    });

    res.status(201).json(asset);
  },
);

/**
 * @swagger
 * /assets/{id}:
 *   put:
 *     tags: [Assets]
 *     summary: Update asset
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  requirePermissions('assets:manage'),
  async (req: AuthRequest, res) => {
    const asset = await prisma.asset.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!asset) {
      throw new NotFoundError('Asset not found');
    }

    const {
      name,
      serialNumber,
      manufacturer,
      model,
      description,
      purchaseDate,
      purchasePrice,
      currentValue,
      warrantyExpiry,
      locationId,
      specifications,
      status,
      condition,
    } = req.body;

    const oldValues = {
      name: asset.name,
      status: asset.status,
      locationId: asset.locationId,
    };

    const updated = await prisma.asset.update({
      where: { id: req.params.id },
      data: {
        name,
        serialNumber,
        manufacturer,
        model,
        description,
        purchaseDate: purchaseDate ? new Date(purchaseDate) : undefined,
        purchasePrice: purchasePrice ? new Decimal(purchasePrice) : undefined,
        currentValue: currentValue ? new Decimal(currentValue) : undefined,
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
    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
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
  },
);

/**
 * @swagger
 * /assets/{id}/assign:
 *   post:
 *     tags: [Assets]
 *     summary: Assign asset to employee
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/assign',
  requirePermissions('assets:manage'),
  validate([
    body('employeeId').notEmpty(),
  ]),
  async (req: AuthRequest, res) => {
    const asset = await prisma.asset.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!asset) {
      throw new NotFoundError('Asset not found');
    }

    if (asset.status === 'ASSIGNED' || asset.status === 'IN_USE') {
      throw new BadRequestError('Asset is already assigned');
    }

    const { employeeId, notes } = req.body;

    // Verify employee
    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, tenantId: req.user!.tenantId },
    });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    const updated = await prisma.asset.update({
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
            assignedBy: req.user!.id,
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
    const user = await prisma.user.findFirst({
      where: { employeeId },
    });

    if (user) {
      await prisma.notification.create({
        data: {
          tenantId: req.user!.tenantId,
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
  },
);

/**
 * @swagger
 * /assets/{id}/unassign:
 *   post:
 *     tags: [Assets]
 *     summary: Unassign asset from employee
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/unassign',
  requirePermissions('assets:manage'),
  validate([body('reason').optional()]),
  async (req: AuthRequest, res) => {
    const asset = await prisma.asset.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
      include: {
        assignedTo: true,
      },
    });

    if (!asset) {
      throw new NotFoundError('Asset not found');
    }

    if (!asset.assignedToId) {
      throw new BadRequestError('Asset is not assigned');
    }

    const history = (asset.assignmentHistory as any[]) || [];
    const lastAssignment = history[history.length - 1];
    if (lastAssignment) {
      lastAssignment.returnedAt = new Date().toISOString();
      lastAssignment.returnedBy = req.user!.id;
      lastAssignment.returnReason = req.body.reason;
    }

    const updated = await prisma.asset.update({
      where: { id: req.params.id },
      data: {
        assignedToId: null,
        assignedAt: null,
        status: 'AVAILABLE',
        assignmentHistory: history,
      },
    });

    res.json(updated);
  },
);

/**
 * @swagger
 * /assets/{id}/maintenance:
 *   post:
 *     tags: [Assets]
 *     summary: Record maintenance
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/maintenance',
  requirePermissions('assets:manage'),
  validate([
    body('type').isIn(['REPAIR', 'SERVICE', 'UPGRADE', 'INSPECTION']),
    body('description').notEmpty(),
  ]),
  async (req: AuthRequest, res) => {
    const asset = await prisma.asset.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!asset) {
      throw new NotFoundError('Asset not found');
    }

    const { type, description, cost, vendor, scheduledDate, completedDate, notes } = req.body;

    const history = (asset.maintenanceHistory as any[]) || [];
    history.push({
      type,
      description,
      cost: cost ? parseFloat(cost) : null,
      vendor,
      scheduledDate,
      completedDate,
      notes,
      recordedBy: req.user!.id,
      recordedAt: new Date().toISOString(),
    });

    const updated = await prisma.asset.update({
      where: { id: req.params.id },
      data: {
        maintenanceHistory: history,
        lastMaintenanceDate: completedDate ? new Date(completedDate) : new Date(),
        status: completedDate ? asset.status : 'MAINTENANCE',
      },
    });

    res.json(updated);
  },
);

/**
 * @swagger
 * /assets/{id}/retire:
 *   post:
 *     tags: [Assets]
 *     summary: Retire asset
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/retire',
  requirePermissions('assets:manage'),
  validate([body('reason').notEmpty()]),
  async (req: AuthRequest, res) => {
    const asset = await prisma.asset.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!asset) {
      throw new NotFoundError('Asset not found');
    }

    if (asset.assignedToId) {
      throw new BadRequestError('Asset must be unassigned before retiring');
    }

    const updated = await prisma.asset.update({
      where: { id: req.params.id },
      data: {
        status: 'RETIRED',
        retiredAt: new Date(),
        retiredReason: req.body.reason,
      },
    });

    res.json(updated);
  },
);

/**
 * @swagger
 * /assets/stats:
 *   get:
 *     tags: [Assets]
 *     summary: Get asset statistics
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/stats', requirePermissions('assets:read'), async (req: AuthRequest, res) => {
  const totalAssets = await prisma.asset.count({
    where: { tenantId: req.user!.tenantId },
  });

  const byStatus = await prisma.asset.groupBy({
    by: ['status'],
    where: { tenantId: req.user!.tenantId },
    _count: true,
  });

  const byCategory = await prisma.asset.groupBy({
    by: ['categoryId'],
    where: { tenantId: req.user!.tenantId },
    _count: true,
    _sum: { currentValue: true },
  });

  const totalValue = await prisma.asset.aggregate({
    where: {
      tenantId: req.user!.tenantId,
      status: { not: 'RETIRED' },
    },
    _sum: { currentValue: true, purchasePrice: true },
  });

  const warrantyExpiring = await prisma.asset.count({
    where: {
      tenantId: req.user!.tenantId,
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

export default router;
