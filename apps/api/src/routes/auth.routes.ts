import { Router } from 'express';
import { body } from 'express-validator';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { nanoid } from 'nanoid';
import { prisma } from '../config/database';
import { config } from '../config';
import { validate } from '../middleware/validate';
import { authenticate, AuthRequest } from '../middleware/auth';
import { BadRequestError, UnauthorizedError } from '../middleware/errorHandler';

const router = Router();

/**
 * @swagger
 * /auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: User login
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password, tenantId]
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *               tenantId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Login successful
 *       401:
 *         description: Invalid credentials
 */
router.post(
  '/login',
  validate([
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 6 }),
    body('tenantId').notEmpty(),
  ]),
  async (req, res) => {
    const { email, password, tenantId } = req.body;

    const user = await prisma.user.findFirst({
      where: {
        email,
        tenantId,
        deletedAt: null,
      },
      include: {
        role: true,
        tenant: true,
      },
    });

    if (!user) {
      throw new UnauthorizedError('Invalid credentials');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedError('Account is not active');
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedError('Invalid credentials');
    }

    // Generate tokens
    const payload = {
      sub: user.id,
      email: user.email,
      tenantId: user.tenantId,
      role: user.role.name,
    };

    const accessToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn,
    });

    const refreshToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.refreshExpiresIn,
    });

    // Create session
    await prisma.session.create({
      data: {
        userId: user.id,
        token: accessToken,
        refreshToken,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: req.ip,
      },
    });

    // Audit log
    await prisma.auditLog.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'LOGIN',
        entityType: 'user',
        entityId: user.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
    });

    const { passwordHash, resetToken, resetTokenExpiry, mfaSecret, ...sanitizedUser } = user;

    res.json({
      user: sanitizedUser,
      accessToken,
      refreshToken,
    });
  },
);

/**
 * @swagger
 * /auth/register:
 *   post:
 *     tags: [Auth]
 *     summary: User registration
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password, firstName, lastName, tenantId]
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *               firstName:
 *                 type: string
 *               lastName:
 *                 type: string
 *               tenantId:
 *                 type: string
 *     responses:
 *       201:
 *         description: Registration successful
 */
router.post(
  '/register',
  validate([
    body('email').isEmail().normalizeEmail(),
    body('password')
      .isLength({ min: 8 })
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/),
    body('firstName').notEmpty().trim(),
    body('lastName').notEmpty().trim(),
    body('tenantId').notEmpty(),
  ]),
  async (req, res) => {
    const { email, password, firstName, lastName, tenantId } = req.body;

    // Check tenant
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      throw new BadRequestError('Invalid tenant');
    }

    // Check existing user
    const existingUser = await prisma.user.findFirst({
      where: { email, tenantId },
    });

    if (existingUser) {
      throw new BadRequestError('Email already registered');
    }

    // Get or create default role
    let role = await prisma.role.findFirst({
      where: { tenantId, name: 'Employee' },
    });

    if (!role) {
      role = await prisma.role.create({
        data: {
          tenantId,
          name: 'Employee',
          permissions: ['read:self', 'update:self'],
          isSystem: true,
        },
      });
    }

    const passwordHash = await bcrypt.hash(password, config.security.bcryptRounds);

    const user = await prisma.user.create({
      data: {
        tenantId,
        email,
        passwordHash,
        firstName,
        lastName,
        roleId: role.id,
        status: 'PENDING',
      },
      include: {
        role: true,
        tenant: true,
      },
    });

    const { passwordHash: _, ...sanitizedUser } = user;

    res.status(201).json({
      user: sanitizedUser,
      message: 'Registration successful. Please wait for admin approval.',
    });
  },
);

/**
 * @swagger
 * /auth/refresh:
 *   post:
 *     tags: [Auth]
 *     summary: Refresh access token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken]
 *             properties:
 *               refreshToken:
 *                 type: string
 *     responses:
 *       200:
 *         description: Token refreshed
 */
router.post(
  '/refresh',
  validate([body('refreshToken').notEmpty()]),
  async (req, res) => {
    const { refreshToken } = req.body;

    try {
      const decoded = jwt.verify(refreshToken, config.jwt.secret) as any;

      const session = await prisma.session.findFirst({
        where: {
          refreshToken,
          userId: decoded.sub,
        },
        include: {
          user: {
            include: { role: true },
          },
        },
      });

      if (!session || session.expiresAt < new Date()) {
        throw new UnauthorizedError('Invalid refresh token');
      }

      const payload = {
        sub: session.user.id,
        email: session.user.email,
        tenantId: session.user.tenantId,
        role: session.user.role.name,
      };

      const newAccessToken = jwt.sign(payload, config.jwt.secret, {
        expiresIn: config.jwt.expiresIn,
      });

      const newRefreshToken = jwt.sign(payload, config.jwt.secret, {
        expiresIn: config.jwt.refreshExpiresIn,
      });

      await prisma.session.update({
        where: { id: session.id },
        data: {
          token: newAccessToken,
          refreshToken: newRefreshToken,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });

      res.json({
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
      });
    } catch (error) {
      throw new UnauthorizedError('Invalid refresh token');
    }
  },
);

/**
 * @swagger
 * /auth/logout:
 *   post:
 *     tags: [Auth]
 *     summary: User logout
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Logout successful
 */
router.post('/logout', authenticate, async (req: AuthRequest, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');

  await prisma.session.deleteMany({
    where: {
      userId: req.user!.id,
      token,
    },
  });

  await prisma.auditLog.create({
    data: {
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'LOGOUT',
      entityType: 'user',
      entityId: req.user!.id,
    },
  });

  res.json({ message: 'Logged out successfully' });
});

/**
 * @swagger
 * /auth/me:
 *   get:
 *     tags: [Auth]
 *     summary: Get current user profile
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User profile
 */
router.get('/me', authenticate, async (req: AuthRequest, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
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
    throw new UnauthorizedError('User not found');
  }

  const { passwordHash, resetToken, resetTokenExpiry, mfaSecret, ...sanitizedUser } = user;
  res.json(sanitizedUser);
});

/**
 * @swagger
 * /auth/forgot-password:
 *   post:
 *     tags: [Auth]
 *     summary: Request password reset
 */
router.post(
  '/forgot-password',
  validate([
    body('email').isEmail().normalizeEmail(),
    body('tenantId').notEmpty(),
  ]),
  async (req, res) => {
    const { email, tenantId } = req.body;

    const user = await prisma.user.findFirst({
      where: { email, tenantId },
    });

    if (user) {
      const resetToken = nanoid(32);
      const resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000);

      await prisma.user.update({
        where: { id: user.id },
        data: { resetToken, resetTokenExpiry },
      });

      // TODO: Send email
    }

    res.json({
      message: 'If your email is registered, you will receive a password reset link.',
    });
  },
);

/**
 * @swagger
 * /auth/reset-password:
 *   post:
 *     tags: [Auth]
 *     summary: Reset password with token
 */
router.post(
  '/reset-password',
  validate([
    body('token').notEmpty(),
    body('password')
      .isLength({ min: 8 })
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/),
  ]),
  async (req, res) => {
    const { token, password } = req.body;

    const user = await prisma.user.findFirst({
      where: {
        resetToken: token,
        resetTokenExpiry: { gt: new Date() },
      },
    });

    if (!user) {
      throw new BadRequestError('Invalid or expired reset token');
    }

    const passwordHash = await bcrypt.hash(password, config.security.bcryptRounds);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        resetToken: null,
        resetTokenExpiry: null,
      },
    });

    await prisma.session.deleteMany({
      where: { userId: user.id },
    });

    await prisma.auditLog.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'PASSWORD_CHANGE',
        entityType: 'user',
        entityId: user.id,
      },
    });

    res.json({ message: 'Password reset successfully' });
  },
);

/**
 * @swagger
 * /auth/change-password:
 *   post:
 *     tags: [Auth]
 *     summary: Change password (authenticated)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/change-password',
  authenticate,
  validate([
    body('currentPassword').notEmpty(),
    body('newPassword')
      .isLength({ min: 8 })
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/),
  ]),
  async (req: AuthRequest, res) => {
    const { currentPassword, newPassword } = req.body;

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
    });

    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) {
      throw new BadRequestError('Current password is incorrect');
    }

    const passwordHash = await bcrypt.hash(newPassword, config.security.bcryptRounds);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    await prisma.auditLog.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'PASSWORD_CHANGE',
        entityType: 'user',
        entityId: user.id,
      },
    });

    res.json({ message: 'Password changed successfully' });
  },
);

export default router;
