import { Router } from 'express';
import { body, query } from 'express-validator';
import { Types } from 'mongoose';
import { AssetCategory, Asset, Employee, User, Notification, AuditLog } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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
  const tenantId = new Types.ObjectId(req.user!.tenantId);

  const categories = await AssetCategory.find({ tenantId, isActive: true })
    .sort({ name: 1 })
    .lean();

  const counts = await Asset.aggregate([
    { $match: { tenantId } },
    { $group: { _id: '$categoryId', count: { $sum: 1 } } },
  ]);
  const countById = new Map(counts.map((c) => [String(c._id), c.count]));

  res.json(
    categories.map((c) => ({
      ...c,
      _count: { assets: countById.get(String(c._id)) ?? 0 },
    })),
  );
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

    const existing = await AssetCategory.findOne({ code, tenantId: req.user!.tenantId });

    if (existing) {
      throw new BadRequestError('Asset category code already exists');
    }

    const category = await AssetCategory.create({
      tenantId: req.user!.tenantId,
      name,
      code,
      description,
      depreciationRate: depreciationRate ? Number(depreciationRate) : undefined,
      usefulLife,
      icon,
      isActive: true,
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

    const where: Record<string, any> = {
      tenantId: req.user!.tenantId,
    };

    if (categoryId) where.categoryId = categoryId;
    if (status) where.status = status;
    if (assignedTo) where.assignedToId = assignedTo;
    if (locationId) where.locationId = locationId;
    if (search) {
      const pattern = new RegExp(escapeRegex(search as string), 'i');
      where.$or = [{ name: pattern }, { assetTag: pattern }, { serialNumber: pattern }];
    }

    const result = await paginate(Asset, where, page, limit, {
      sort: { createdAt: -1 },
      populate: [
        { path: 'category', select: 'name icon' },
        {
          path: 'assignedTo',
          select: 'firstName lastName avatar departmentId',
          populate: { path: 'department', select: 'name' },
        },
      ],
    });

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

  const assets = await Asset.find({
    tenantId: req.user!.tenantId,
    assignedToId: req.user!.employeeId,
    status: { $in: ['ASSIGNED', 'IN_USE'] },
  })
    .populate({ path: 'category', select: 'name icon' })
    .sort({ assignedAt: -1 });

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
  const asset = await Asset.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  })
    .populate('category')
    .populate({
      path: 'assignedTo',
      select: 'firstName lastName email employeeNumber departmentId',
      populate: { path: 'department', select: 'name' },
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

    const existing = await Asset.findOne({ assetTag, tenantId: req.user!.tenantId });

    if (existing) {
      throw new BadRequestError('Asset tag already exists');
    }

    const asset = await Asset.create({
      tenantId: req.user!.tenantId,
      name,
      assetTag,
      categoryId,
      serialNumber,
      manufacturer,
      modelNumber: model,
      description,
      purchaseDate: purchaseDate ? new Date(purchaseDate) : undefined,
      purchasePrice: purchasePrice ? Number(purchasePrice) : undefined,
      currentValue: purchasePrice ? Number(purchasePrice) : undefined,
      warrantyExpiry: warrantyExpiry ? new Date(warrantyExpiry) : undefined,
      locationId,
      specifications: specifications || {},
      status: 'AVAILABLE',
    });

    await AuditLog.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'asset',
      entityId: String(asset._id),
      newValues: { name, assetTag, categoryId },
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    const created = await Asset.findById(asset._id).populate({ path: 'category', select: 'name' });

    res.status(201).json(created);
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
    const asset = await Asset.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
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

    const updated = await Asset.findByIdAndUpdate(
      req.params.id,
      {
        name,
        serialNumber,
        manufacturer,
        modelNumber: model,
        description,
        purchaseDate: purchaseDate ? new Date(purchaseDate) : undefined,
        purchasePrice: purchasePrice ? Number(purchasePrice) : undefined,
        currentValue: currentValue ? Number(currentValue) : undefined,
        warrantyExpiry: warrantyExpiry ? new Date(warrantyExpiry) : undefined,
        locationId,
        specifications,
        status,
        condition,
      },
      { new: true, runValidators: true },
    )
      .populate({ path: 'category', select: 'name' })
      .populate({ path: 'assignedTo', select: 'firstName lastName' });

    await AuditLog.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'asset',
      entityId: String(asset._id),
      oldValues,
      newValues: { name, status, locationId },
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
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
    const asset = await Asset.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
    });

    if (!asset) {
      throw new NotFoundError('Asset not found');
    }

    if (asset.status === 'ASSIGNED' || asset.status === 'IN_USE') {
      throw new BadRequestError('Asset is already assigned');
    }

    const { employeeId, notes } = req.body;

    const employee = await Employee.findOne({ _id: employeeId, tenantId: req.user!.tenantId });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    const updated = await Asset.findByIdAndUpdate(
      req.params.id,
      {
        assignedToId: employeeId,
        assignedAt: new Date(),
        status: 'ASSIGNED',
        $push: {
          assignmentHistory: {
            employeeId,
            employeeName: `${employee.firstName} ${employee.lastName}`,
            assignedAt: new Date().toISOString(),
            assignedBy: req.user!.id,
            notes,
          },
        },
      },
      { new: true },
    ).populate({ path: 'assignedTo', select: 'firstName lastName email' });

    // Notify employee
    const user = await User.findOne({ employeeId });

    if (user) {
      await Notification.create({
        tenantId: req.user!.tenantId,
        userId: user._id,
        type: 'ASSET_ASSIGNED',
        title: 'Asset Assigned',
        message: `You have been assigned: ${asset.name} (${asset.assetTag})`,
        data: {
          entityType: 'asset',
          entityId: asset._id,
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
    const asset = await Asset.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
    });

    if (!asset) {
      throw new NotFoundError('Asset not found');
    }

    if (!asset.assignedToId) {
      throw new BadRequestError('Asset is not assigned');
    }

    const history = [...(asset.assignmentHistory ?? [])];
    const lastAssignment = history[history.length - 1];
    if (lastAssignment) {
      lastAssignment.returnedAt = new Date().toISOString();
      lastAssignment.returnedBy = req.user!.id;
      lastAssignment.returnReason = req.body.reason;
    }

    const updated = await Asset.findByIdAndUpdate(
      req.params.id,
      {
        assignedToId: null,
        assignedAt: null,
        status: 'AVAILABLE',
        assignmentHistory: history,
      },
      { new: true },
    );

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
    const asset = await Asset.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
    });

    if (!asset) {
      throw new NotFoundError('Asset not found');
    }

    const { type, description, cost, vendor, scheduledDate, completedDate, notes } = req.body;

    const updated = await Asset.findByIdAndUpdate(
      req.params.id,
      {
        $push: {
          maintenanceHistory: {
            type,
            description,
            cost: cost ? parseFloat(cost) : null,
            vendor,
            scheduledDate,
            completedDate,
            notes,
            recordedBy: req.user!.id,
            recordedAt: new Date().toISOString(),
          },
        },
        lastMaintenanceDate: completedDate ? new Date(completedDate) : new Date(),
        status: completedDate ? asset.status : 'MAINTENANCE',
      },
      { new: true },
    );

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
    const asset = await Asset.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
    });

    if (!asset) {
      throw new NotFoundError('Asset not found');
    }

    if (asset.assignedToId) {
      throw new BadRequestError('Asset must be unassigned before retiring');
    }

    const updated = await Asset.findByIdAndUpdate(
      req.params.id,
      {
        status: 'RETIRED',
        retiredAt: new Date(),
        retiredReason: req.body.reason,
      },
      { new: true },
    );

    res.json(updated);
  },
);

/**
 * @swagger
 * /assets/reports/stats:
 *   get:
 *     tags: [Assets]
 *     summary: Get asset statistics
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/stats', requirePermissions('assets:read'), async (req: AuthRequest, res) => {
  const tenantId = new Types.ObjectId(req.user!.tenantId);
  const now = new Date();

  const totalAssets = await Asset.countDocuments({ tenantId });

  const byStatus = await Asset.aggregate([
    { $match: { tenantId } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const byCategory = await Asset.aggregate([
    { $match: { tenantId } },
    {
      $group: {
        _id: '$categoryId',
        count: { $sum: 1 },
        totalCurrentValue: { $sum: '$currentValue' },
      },
    },
  ]);

  const [totals] = await Asset.aggregate([
    { $match: { tenantId, status: { $ne: 'RETIRED' } } },
    {
      $group: {
        _id: null,
        currentValue: { $sum: '$currentValue' },
        purchasePrice: { $sum: '$purchasePrice' },
      },
    },
  ]);

  const warrantyExpiring = await Asset.countDocuments({
    tenantId,
    status: { $ne: 'RETIRED' },
    warrantyExpiry: {
      $lte: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      $gte: now,
    },
  });

  res.json({
    totalAssets,
    byStatus,
    byCategory,
    totalValue: {
      currentValue: totals?.currentValue ?? 0,
      purchasePrice: totals?.purchasePrice ?? 0,
    },
    warrantyExpiring,
  });
});

export default router;
