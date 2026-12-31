import { Router } from 'express';
import { body, query } from 'express-validator';
import { Types } from 'mongoose';
import { Department, Employee, AuditLog } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';
import { assertInCompany, assertNoLoop } from '../services/access-scope';
import { forViewer } from '../services/employee-view';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

/** Count of non-deleted employees per department for a tenant. */
async function employeeCountsByDepartment(tenantId: Types.ObjectId): Promise<Map<string, number>> {
  const rows = await Employee.aggregate([
    { $match: { tenantId, deletedAt: null } },
    { $group: { _id: '$departmentId', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
}

/**
 * @swagger
 * /departments:
 *   get:
 *     tags: [Departments]
 *     summary: List all departments
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  requirePermissions('departments:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('includeInactive').optional().isBoolean(),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const includeInactive = req.query.includeInactive === 'true';
    const tenantId = new Types.ObjectId(req.user!.tenantId);

    const where: Record<string, any> = { tenantId };
    if (!includeInactive) {
      where.isActive = true;
    }

    const result = await paginate(Department, where, page, limit, {
      sort: { name: 1 },
      populate: [
        { path: 'parent', select: 'name code' },
        { path: 'head', select: 'firstName lastName' },
        {
          path: 'children',
          match: includeInactive ? {} : { isActive: true },
          select: 'name code',
        },
      ],
    });

    const counts = await employeeCountsByDepartment(tenantId);
    result.data = result.data.map((d: any) => ({
      ...(typeof d.toObject === 'function' ? d.toObject() : d),
      _count: { employees: counts.get(String(d._id)) ?? 0 },
    }));

    res.json(result);
  },
);

/**
 * @swagger
 * /departments/tree:
 *   get:
 *     tags: [Departments]
 *     summary: Get department hierarchy tree
 *     security:
 *       - bearerAuth: []
 */
router.get('/tree', requirePermissions('departments:read'), async (req: AuthRequest, res) => {
  const tenantId = new Types.ObjectId(req.user!.tenantId);

  const departments = await Department.find({ tenantId, isActive: true })
    .sort({ name: 1 })
    .lean();

  const counts = await employeeCountsByDepartment(tenantId);

  // Build tree structure. Each department is placed once, so a loop in old data can't hide or repeat anyone.
  const placed = new Set<string>();
  const known = new Set(departments.map((d) => String(d._id)));
  const node = (d: any): any => {
    placed.add(String(d._id));
    return {
      id: String(d._id),
      name: d.name,
      code: d.code,
      employeeCount: counts.get(String(d._id)) ?? 0,
      children: departments
        .filter((c) => String(c.parentId || '') === String(d._id) && !placed.has(String(c._id)))
        .map((c) => (placed.has(String(c._id)) ? null : node(c)))
        .filter(Boolean),
    };
  };
  const tree = departments.filter((d) => !d.parentId || !known.has(String(d.parentId))).map(node);
  // Anything left sits in a loop: show it at the top so it can be corrected.
  for (const d of departments) if (!placed.has(String(d._id))) tree.push(node(d));
  res.json(tree);
});

/**
 * @swagger
 * /departments/{id}:
 *   get:
 *     tags: [Departments]
 *     summary: Get department by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', requirePermissions('departments:read'), async (req: AuthRequest, res) => {
  const department = await Department.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  })
    .populate('parent')
    .populate({ path: 'children', match: { isActive: true } })
    .populate({
      path: 'employees',
      match: { deletedAt: null },
      select: 'firstName lastName email avatar designationId',
      options: { limit: 10 },
      populate: { path: 'designation', select: 'name title' },
    });

  if (!department) {
    throw new NotFoundError('Department not found');
  }

  const employeeCount = await Employee.countDocuments({
    departmentId: department._id,
    deletedAt: null,
  });

  res.json({ ...department.toObject(), _count: { employees: employeeCount } });
});

/**
 * @swagger
 * /departments:
 *   post:
 *     tags: [Departments]
 *     summary: Create new department
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  requirePermissions('departments:create'),
  validate([
    body('name').notEmpty().trim(),
    body('code').notEmpty().trim(),
    body('description').optional(),
    body('parentId').optional(),
    body('headId').optional(),
    body('costCenter').optional(),
  ]),
  async (req: AuthRequest, res) => {
    const { name, code, description, parentId, headId, costCenter } = req.body;

    const existing = await Department.findOne({ code, tenantId: req.user!.tenantId });

    if (existing) {
      throw new BadRequestError('Department code already exists');
    }

    // Verify parent if provided
    if (parentId) {
      const parent = await Department.findOne({ _id: parentId, tenantId: req.user!.tenantId });
      if (!parent) {
        throw new BadRequestError('Invalid parent department');
      }
    }
    await assertInCompany(Employee, req.user!.tenantId, headId, 'Department head', { deletedAt: null });

    const department = await Department.create({
      tenantId: req.user!.tenantId,
      name,
      code,
      description,
      parentId: parentId || undefined,
      headId: headId || undefined,
      costCenter,
      isActive: true,
    });

    await AuditLog.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'department',
      entityId: String(department._id),
      newValues: { name, code },
    });

    const created = await Department.findById(department._id).populate({ path: 'parent', select: 'name' });

    res.status(201).json(created);
  },
);

/**
 * @swagger
 * /departments/{id}:
 *   put:
 *     tags: [Departments]
 *     summary: Update department
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  requirePermissions('departments:update'),
  validate([
    body('name').optional().trim(),
    body('description').optional(),
    body('parentId').optional(),
    body('headId').optional(),
    body('costCenter').optional(),
    body('isActive').optional().isBoolean(),
  ]),
  async (req: AuthRequest, res) => {
    const department = await Department.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
    });

    if (!department) {
      throw new NotFoundError('Department not found');
    }

    // Prevent circular parent reference
    if (req.body.parentId === req.params.id) {
      throw new BadRequestError('Department cannot be its own parent');
    }

    // The code identifies the department in imports, so it doesn't change here.
    const updateData: Record<string, any> = {};
    for (const field of ['name', 'description', 'parentId', 'headId', 'costCenter', 'isActive']) {
      if (req.body[field] !== undefined) updateData[field] = req.body[field];
    }
    for (const ref of ['parentId', 'headId']) if (updateData[ref] === '') updateData[ref] = null;
    await assertInCompany(Department, req.user!.tenantId, updateData.parentId, 'Parent department');
    await assertInCompany(Employee, req.user!.tenantId, updateData.headId, 'Department head', { deletedAt: null });
    if (updateData.parentId) {
      await assertNoLoop(Department, req.user!.tenantId, department._id, updateData.parentId, 'parentId',
        'That department sits under this one, so it cannot be its parent');
    }

    const updated = await Department.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    }).populate({ path: 'parent', select: 'name' });

    const employeeCount = await Employee.countDocuments({ departmentId: department._id, deletedAt: null });

    await AuditLog.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'UPDATE',
      entityType: 'department',
      entityId: String(department._id),
      oldValues: department.toObject(),
      newValues: updateData,
    });

    res.json({ ...updated?.toObject(), _count: { employees: employeeCount } });
  },
);

/**
 * @swagger
 * /departments/{id}:
 *   delete:
 *     tags: [Departments]
 *     summary: Delete department
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', requirePermissions('departments:delete'), async (req: AuthRequest, res) => {
  const department = await Department.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  });

  if (!department) {
    throw new NotFoundError('Department not found');
  }

  const [employeeCount, childCount] = await Promise.all([
    Employee.countDocuments({ departmentId: department._id }),
    Department.countDocuments({ parentId: department._id }),
  ]);

  if (employeeCount > 0) {
    throw new BadRequestError('Cannot delete department with employees');
  }

  if (childCount > 0) {
    throw new BadRequestError('Cannot delete department with sub-departments');
  }

  await Department.deleteOne({ _id: department._id });

  await AuditLog.create({
    tenantId: req.user!.tenantId,
    userId: req.user!.id,
    action: 'DELETE',
    entityType: 'department',
    entityId: req.params.id,
  });

  res.json({ message: 'Department deleted successfully' });
});

/**
 * @swagger
 * /departments/{id}/employees:
 *   get:
 *     tags: [Departments]
 *     summary: Get department employees
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/employees', requirePermissions('departments:read'), async (req: AuthRequest, res) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;

  const result = await paginate(
    Employee,
    {
      departmentId: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    },
    page,
    limit,
    {
      sort: { firstName: 1 },
      populate: [
        { path: 'designation', select: 'name title' },
        { path: 'manager', select: 'firstName lastName' },
      ],
    },
  );

  res.json({ ...result, data: result.data.map((e: any) => forViewer(req, e)) });
});

export default router;
