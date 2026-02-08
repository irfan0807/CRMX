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

    const where: any = {
      tenantId: req.user!.tenantId,
    };

    if (!includeInactive) {
      where.isActive = true;
    }

    const result = await paginate(
      prisma.department,
      {
        where,
        orderBy: { name: 'asc' },
        include: {
          parent: { select: { id: true, name: true, code: true } },
          children: {
            where: includeInactive ? {} : { isActive: true },
            select: { id: true, name: true, code: true },
          },
          _count: {
            select: { employees: true },
          },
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
 * /departments/tree:
 *   get:
 *     tags: [Departments]
 *     summary: Get department hierarchy tree
 *     security:
 *       - bearerAuth: []
 */
router.get('/tree', requirePermissions('departments:read'), async (req: AuthRequest, res) => {
  const departments = await prisma.department.findMany({
    where: {
      tenantId: req.user!.tenantId,
      isActive: true,
    },
    include: {
      _count: { select: { employees: true } },
    },
    orderBy: { name: 'asc' },
  });

  // Build tree structure
  const buildTree = (parentId: string | null): any[] => {
    return departments
      .filter((d) => d.parentId === parentId)
      .map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        employeeCount: d._count.employees,
        children: buildTree(d.id),
      }));
  };

  const tree = buildTree(null);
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
  const department = await prisma.department.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
    },
    include: {
      parent: true,
      children: { where: { isActive: true } },
      employees: {
        where: { deletedAt: null },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          designation: { select: { name: true } },
          avatar: true,
        },
        take: 10,
      },
      _count: { select: { employees: true } },
    },
  });

  if (!department) {
    throw new NotFoundError('Department not found');
  }

  res.json(department);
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

    // Check unique code
    const existing = await prisma.department.findFirst({
      where: {
        code,
        tenantId: req.user!.tenantId,
      },
    });

    if (existing) {
      throw new BadRequestError('Department code already exists');
    }

    // Verify parent if provided
    if (parentId) {
      const parent = await prisma.department.findFirst({
        where: { id: parentId, tenantId: req.user!.tenantId },
      });
      if (!parent) {
        throw new BadRequestError('Invalid parent department');
      }
    }

    const department = await prisma.department.create({
      data: {
        tenantId: req.user!.tenantId,
        name,
        code,
        description,
        parentId,
        headId,
        costCenter,
        isActive: true,
      },
      include: {
        parent: { select: { id: true, name: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
        action: 'CREATE',
        entityType: 'department',
        entityId: department.id,
        newValues: { name, code },
      },
    });

    res.status(201).json(department);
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
    const department = await prisma.department.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!department) {
      throw new NotFoundError('Department not found');
    }

    // Prevent circular parent reference
    if (req.body.parentId === req.params.id) {
      throw new BadRequestError('Department cannot be its own parent');
    }

    const updateData = { ...req.body };
    delete updateData.code; // Don't allow code change
    delete updateData.tenantId;

    const updated = await prisma.department.update({
      where: { id: req.params.id },
      data: updateData,
      include: {
        parent: { select: { id: true, name: true } },
        _count: { select: { employees: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
        action: 'UPDATE',
        entityType: 'department',
        entityId: updated.id,
        oldValues: department,
        newValues: updateData,
      },
    });

    res.json(updated);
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
  const department = await prisma.department.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
    },
    include: {
      _count: { select: { employees: true, children: true } },
    },
  });

  if (!department) {
    throw new NotFoundError('Department not found');
  }

  if (department._count.employees > 0) {
    throw new BadRequestError('Cannot delete department with employees');
  }

  if (department._count.children > 0) {
    throw new BadRequestError('Cannot delete department with sub-departments');
  }

  await prisma.department.delete({
    where: { id: req.params.id },
  });

  await prisma.auditLog.create({
    data: {
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'DELETE',
      entityType: 'department',
      entityId: req.params.id,
    },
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
    prisma.employee,
    {
      where: {
        departmentId: req.params.id,
        tenantId: req.user!.tenantId,
        deletedAt: null,
      },
      orderBy: { firstName: 'asc' },
      include: {
        designation: { select: { id: true, name: true } },
        manager: { select: { id: true, firstName: true, lastName: true } },
      },
    },
    page,
    limit,
  );

  res.json(result);
});

export default router;
