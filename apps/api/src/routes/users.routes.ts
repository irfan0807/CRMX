import { Router } from 'express';
import { body, query } from 'express-validator';
import bcrypt from 'bcryptjs';
import { prisma, paginate } from '../config/database';
import { config } from '../config';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';

const router = Router();

// All routes require authentication
router.use(authenticate);

/**
 * @swagger
 * /users:
 *   get:
 *     tags: [Users]
 *     summary: List all users
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: List of users
 */
router.get(
  '/',
  requirePermissions('users:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const search = req.query.search as string;

    const where: any = {
      tenantId: req.user!.tenantId,
      deletedAt: null,
    };

    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const result = await paginate(
      prisma.user,
      {
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          role: true,
          employee: {
            select: {
              id: true,
              employeeNumber: true,
              department: { select: { id: true, name: true } },
            },
          },
        },
      },
      page,
      limit,
    );

    // Sanitize passwords
    result.data = result.data.map((user: any) => {
      const { passwordHash, resetToken, resetTokenExpiry, mfaSecret, ...sanitized } = user;
      return sanitized;
    });

    res.json(result);
  },
);

/**
 * @swagger
 * /users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: Get user by ID
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: User details
 *       404:
 *         description: User not found
 */
router.get('/:id', requirePermissions('users:read'), async (req: AuthRequest, res) => {
  const user = await prisma.user.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    },
    include: {
      role: true,
      tenant: true,
      employee: {
        include: {
          department: true,
          designation: true,
        },
      },
    },
  });

  if (!user) {
    throw new NotFoundError('User not found');
  }

  const { passwordHash, resetToken, resetTokenExpiry, mfaSecret, ...sanitized } = user;
  res.json(sanitized);
});

/**
 * @swagger
 * /users:
 *   post:
 *     tags: [Users]
 *     summary: Create new user
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password, firstName, lastName, roleId]
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *               firstName:
 *                 type: string
 *               lastName:
 *                 type: string
 *               roleId:
 *                 type: string
 *               phone:
 *                 type: string
 *               employeeId:
 *                 type: string
 *               status:
 *                 type: string
 *                 enum: [ACTIVE, INACTIVE, PENDING, SUSPENDED]
 *     responses:
 *       201:
 *         description: User created
 */
router.post(
  '/',
  requirePermissions('users:create'),
  validate([
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 8 }),
    body('firstName').notEmpty().trim(),
    body('lastName').notEmpty().trim(),
    body('roleId').notEmpty(),
    body('phone').optional(),
    body('employeeId').optional(),
    body('status').optional().isIn(['ACTIVE', 'INACTIVE', 'PENDING', 'SUSPENDED']),
  ]),
  async (req: AuthRequest, res) => {
    const { email, password, firstName, lastName, roleId, phone, employeeId, status } = req.body;

    // Check existing
    const existing = await prisma.user.findFirst({
      where: { email, tenantId: req.user!.tenantId },
    });

    if (existing) {
      throw new BadRequestError('Email already exists');
    }

    // Verify role
    const role = await prisma.role.findFirst({
      where: { id: roleId, tenantId: req.user!.tenantId },
    });

    if (!role) {
      throw new BadRequestError('Invalid role');
    }

    const passwordHash = await bcrypt.hash(password, config.security.bcryptRounds);

    const user = await prisma.user.create({
      data: {
        tenantId: req.user!.tenantId,
        email,
        passwordHash,
        firstName,
        lastName,
        phone,
        roleId,
        employeeId,
        status: status || 'ACTIVE',
      },
      include: { role: true },
    });

    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
        action: 'CREATE',
        entityType: 'user',
        entityId: user.id,
        newValues: { email, firstName, lastName, roleId },
      },
    });

    const { passwordHash: _, ...sanitized } = user;
    res.status(201).json(sanitized);
  },
);

/**
 * @swagger
 * /users/{id}:
 *   put:
 *     tags: [Users]
 *     summary: Update user
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  requirePermissions('users:update'),
  validate([
    body('firstName').optional().trim(),
    body('lastName').optional().trim(),
    body('phone').optional(),
    body('roleId').optional(),
    body('status').optional().isIn(['ACTIVE', 'INACTIVE', 'PENDING', 'SUSPENDED']),
    body('password').optional().isLength({ min: 8 }),
  ]),
  async (req: AuthRequest, res) => {
    const user = await prisma.user.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
        deletedAt: null,
      },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    const updateData: any = { ...req.body };
    delete updateData.email; // Don't allow email change

    if (updateData.password) {
      updateData.passwordHash = await bcrypt.hash(updateData.password, config.security.bcryptRounds);
      delete updateData.password;
    }

    const updated = await prisma.user.update({
      where: { id: req.params.id },
      data: updateData,
      include: { role: true },
    });

    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
        action: 'UPDATE',
        entityType: 'user',
        entityId: updated.id,
        oldValues: user,
        newValues: updateData,
      },
    });

    const { passwordHash, resetToken, resetTokenExpiry, mfaSecret, ...sanitized } = updated;
    res.json(sanitized);
  },
);

/**
 * @swagger
 * /users/{id}:
 *   delete:
 *     tags: [Users]
 *     summary: Delete user (soft delete)
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', requirePermissions('users:delete'), async (req: AuthRequest, res) => {
  const user = await prisma.user.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    },
  });

  if (!user) {
    throw new NotFoundError('User not found');
  }

  await prisma.user.update({
    where: { id: req.params.id },
    data: { deletedAt: new Date() },
  });

  await prisma.session.deleteMany({
    where: { userId: req.params.id },
  });

  await prisma.auditLog.create({
    data: {
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'DELETE',
      entityType: 'user',
      entityId: req.params.id,
    },
  });

  res.json({ message: 'User deleted successfully' });
});

/**
 * @swagger
 * /users/{id}/status:
 *   patch:
 *     tags: [Users]
 *     summary: Update user status
 *     security:
 *       - bearerAuth: []
 */
router.patch(
  '/:id/status',
  requirePermissions('users:update'),
  validate([body('status').isIn(['ACTIVE', 'INACTIVE', 'PENDING', 'SUSPENDED'])]),
  async (req: AuthRequest, res) => {
    const user = await prisma.user.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
        deletedAt: null,
      },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    const updated = await prisma.user.update({
      where: { id: req.params.id },
      data: { status: req.body.status },
      select: { id: true, email: true, status: true },
    });

    res.json(updated);
  },
);

export default router;
