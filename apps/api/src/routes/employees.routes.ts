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
 * /employees:
 *   get:
 *     tags: [Employees]
 *     summary: List all employees
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  requirePermissions('employees:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('departmentId').optional(),
    query('status').optional(),
    query('search').optional(),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { departmentId, status, search } = req.query;

    const where: any = {
      tenantId: req.user!.tenantId,
      deletedAt: null,
    };

    if (departmentId) where.departmentId = departmentId;
    if (status) where.employmentStatus = status;
    if (search) {
      where.OR = [
        { firstName: { contains: search as string, mode: 'insensitive' } },
        { lastName: { contains: search as string, mode: 'insensitive' } },
        { email: { contains: search as string, mode: 'insensitive' } },
        { employeeNumber: { contains: search as string, mode: 'insensitive' } },
      ];
    }

    const result = await paginate(
      prisma.employee,
      {
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          department: { select: { id: true, name: true, code: true } },
          designation: { select: { id: true, name: true } },
          manager: { select: { id: true, firstName: true, lastName: true } },
          workLocation: { select: { id: true, name: true } },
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
 * /employees/{id}:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', requirePermissions('employees:read'), async (req: AuthRequest, res) => {
  const employee = await prisma.employee.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    },
    include: {
      department: true,
      designation: true,
      manager: { select: { id: true, firstName: true, lastName: true, email: true } },
      directReports: { select: { id: true, firstName: true, lastName: true, email: true } },
      workLocation: true,
      user: { select: { id: true, email: true, status: true, role: true } },
      salaryRecords: {
        where: { isCurrent: true },
        take: 1,
      },
      leaveBalances: {
        include: { leaveType: true },
      },
    },
  });

  if (!employee) {
    throw new NotFoundError('Employee not found');
  }

  res.json(employee);
});

/**
 * @swagger
 * /employees:
 *   post:
 *     tags: [Employees]
 *     summary: Create new employee
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  requirePermissions('employees:create'),
  validate([
    body('employeeNumber').notEmpty(),
    body('firstName').notEmpty().trim(),
    body('lastName').notEmpty().trim(),
    body('email').isEmail().normalizeEmail(),
    body('departmentId').notEmpty(),
    body('hireDate').isISO8601(),
    body('employmentType').optional().isIn(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'TEMPORARY', 'FREELANCE']),
  ]),
  async (req: AuthRequest, res) => {
    const {
      employeeNumber,
      firstName,
      lastName,
      email,
      personalEmail,
      phone,
      mobilePhone,
      dateOfBirth,
      gender,
      maritalStatus,
      nationality,
      departmentId,
      designationId,
      managerId,
      employmentType,
      hireDate,
      probationEndDate,
      workLocationId,
      remoteWork,
      currentAddress,
      permanentAddress,
      bankName,
      bankAccountNumber,
      taxId,
      emergencyContact,
      customFields,
      tags,
    } = req.body;

    // Check unique constraints
    const existing = await prisma.employee.findFirst({
      where: {
        tenantId: req.user!.tenantId,
        OR: [{ employeeNumber }, { email }],
      },
    });

    if (existing) {
      throw new BadRequestError(
        existing.employeeNumber === employeeNumber
          ? 'Employee number already exists'
          : 'Email already exists',
      );
    }

    // Verify department
    const department = await prisma.department.findFirst({
      where: { id: departmentId, tenantId: req.user!.tenantId },
    });

    if (!department) {
      throw new BadRequestError('Invalid department');
    }

    const employee = await prisma.employee.create({
      data: {
        tenantId: req.user!.tenantId,
        employeeNumber,
        firstName,
        lastName,
        email,
        personalEmail,
        phone,
        mobilePhone,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
        gender,
        maritalStatus,
        nationality,
        departmentId,
        designationId,
        managerId,
        employmentType: employmentType || 'FULL_TIME',
        employmentStatus: 'ACTIVE',
        hireDate: new Date(hireDate),
        probationEndDate: probationEndDate ? new Date(probationEndDate) : undefined,
        workLocationId,
        remoteWork: remoteWork || false,
        currentAddress,
        permanentAddress,
        bankName,
        bankAccountNumber,
        taxId,
        emergencyContact,
        customFields: customFields || {},
        tags: tags || [],
      },
      include: {
        department: true,
        designation: true,
        manager: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
        action: 'CREATE',
        entityType: 'employee',
        entityId: employee.id,
        newValues: { employeeNumber, firstName, lastName, email },
      },
    });

    res.status(201).json(employee);
  },
);

/**
 * @swagger
 * /employees/{id}:
 *   put:
 *     tags: [Employees]
 *     summary: Update employee
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  requirePermissions('employees:update'),
  async (req: AuthRequest, res) => {
    const employee = await prisma.employee.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
        deletedAt: null,
      },
    });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    const updateData = { ...req.body };
    delete updateData.employeeNumber; // Don't allow changing employee number
    delete updateData.tenantId;

    // Convert dates
    if (updateData.dateOfBirth) updateData.dateOfBirth = new Date(updateData.dateOfBirth);
    if (updateData.hireDate) updateData.hireDate = new Date(updateData.hireDate);
    if (updateData.probationEndDate) updateData.probationEndDate = new Date(updateData.probationEndDate);
    if (updateData.confirmationDate) updateData.confirmationDate = new Date(updateData.confirmationDate);
    if (updateData.terminationDate) updateData.terminationDate = new Date(updateData.terminationDate);

    const updated = await prisma.employee.update({
      where: { id: req.params.id },
      data: updateData,
      include: {
        department: true,
        designation: true,
        manager: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
        action: 'UPDATE',
        entityType: 'employee',
        entityId: updated.id,
        oldValues: employee,
        newValues: updateData,
      },
    });

    res.json(updated);
  },
);

/**
 * @swagger
 * /employees/{id}:
 *   delete:
 *     tags: [Employees]
 *     summary: Delete employee (soft delete)
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', requirePermissions('employees:delete'), async (req: AuthRequest, res) => {
  const employee = await prisma.employee.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    },
  });

  if (!employee) {
    throw new NotFoundError('Employee not found');
  }

  await prisma.employee.update({
    where: { id: req.params.id },
    data: { deletedAt: new Date() },
  });

  await prisma.auditLog.create({
    data: {
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'DELETE',
      entityType: 'employee',
      entityId: req.params.id,
    },
  });

  res.json({ message: 'Employee deleted successfully' });
});

/**
 * @swagger
 * /employees/{id}/documents:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee documents
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/documents', requirePermissions('employees:read'), async (req: AuthRequest, res) => {
  const documents = await prisma.document.findMany({
    where: {
      employeeId: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json(documents);
});

/**
 * @swagger
 * /employees/{id}/salary-history:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee salary history
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/salary-history', requirePermissions('payroll:read'), async (req: AuthRequest, res) => {
  const salaryRecords = await prisma.salaryRecord.findMany({
    where: {
      employeeId: req.params.id,
      tenantId: req.user!.tenantId,
    },
    orderBy: { effectiveFrom: 'desc' },
  });

  res.json(salaryRecords);
});

/**
 * @swagger
 * /employees/{id}/leave-balances:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee leave balances
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/leave-balances', requirePermissions('leaves:read'), async (req: AuthRequest, res) => {
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  const balances = await prisma.leaveBalance.findMany({
    where: {
      employeeId: req.params.id,
      tenantId: req.user!.tenantId,
      year,
    },
    include: { leaveType: true },
  });

  res.json(balances);
});

/**
 * @swagger
 * /employees/{id}/org-chart:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee org chart (direct reports)
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id/org-chart', requirePermissions('employees:read'), async (req: AuthRequest, res) => {
  const employee = await prisma.employee.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    },
    include: {
      department: true,
      designation: true,
      manager: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          designation: { select: { name: true } },
          avatar: true,
        },
      },
      directReports: {
        where: { deletedAt: null },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          designation: { select: { name: true } },
          avatar: true,
          directReports: {
            where: { deletedAt: null },
            select: {
              id: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      },
    },
  });

  if (!employee) {
    throw new NotFoundError('Employee not found');
  }

  res.json(employee);
});

/**
 * @swagger
 * /employees/stats:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee statistics
 *     security:
 *       - bearerAuth: []
 */
router.get('/stats/overview', requirePermissions('employees:read'), async (req: AuthRequest, res) => {
  const tenantId = req.user!.tenantId;

  const [
    totalEmployees,
    activeEmployees,
    onLeaveEmployees,
    newHiresThisMonth,
    byDepartment,
    byEmploymentType,
    byStatus,
  ] = await Promise.all([
    prisma.employee.count({ where: { tenantId, deletedAt: null } }),
    prisma.employee.count({ where: { tenantId, employmentStatus: 'ACTIVE', deletedAt: null } }),
    prisma.employee.count({ where: { tenantId, employmentStatus: 'ON_LEAVE', deletedAt: null } }),
    prisma.employee.count({
      where: {
        tenantId,
        deletedAt: null,
        hireDate: {
          gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
        },
      },
    }),
    prisma.employee.groupBy({
      by: ['departmentId'],
      where: { tenantId, deletedAt: null },
      _count: true,
    }),
    prisma.employee.groupBy({
      by: ['employmentType'],
      where: { tenantId, deletedAt: null },
      _count: true,
    }),
    prisma.employee.groupBy({
      by: ['employmentStatus'],
      where: { tenantId, deletedAt: null },
      _count: true,
    }),
  ]);

  res.json({
    totalEmployees,
    activeEmployees,
    onLeaveEmployees,
    newHiresThisMonth,
    byDepartment,
    byEmploymentType,
    byStatus,
  });
});

export default router;
