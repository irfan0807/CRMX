import { Router } from 'express';
import { body } from 'express-validator';
import { hashPassword, verifyPassword } from '../services/password';
import jwt from 'jsonwebtoken';
import { randomUUID, createHash } from 'crypto';
import { emailService } from '../services/email.service';
import { logger } from '../utils/logger';
import { nanoid } from 'nanoid';
import { db } from '../config/database';
import { config } from '../config';
import { validate } from '../middleware/validate';
import { authenticate, AuthRequest } from '../middleware/auth';
import { AppError, BadRequestError, UnauthorizedError } from '../middleware/errorHandler';
import { tenantAccess, assertTenantAccess } from '../services/tenant-access';

const router: ReturnType<typeof Router> = Router();

const hashResetToken = (token: string) => createHash('sha256').update(token).digest('hex');

let dummy: Promise<string> | null = null;
/** A real hash to check against when no account matches, so timing doesn't reveal which emails exist. */
function dummyHash(): Promise<string> {
  if (!dummy) dummy = hashPassword(`no-such-account-${randomUUID()}`, config.security.bcryptRounds);
  return dummy;
}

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
 *             required: [email, password]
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
    body('tenantId').optional(),
  ]),
  async (req, res) => {
    const { email, password, tenantId } = req.body;

    const query: Record<string, any> = { email, deletedAt: null };
    if (tenantId) {
      if (!/^[a-f0-9]{24}$/i.test(String(tenantId))) throw new UnauthorizedError('Invalid credentials');
      query.tenantId = tenantId;
    }

    // One person can belong to more than one company (a payroll consultant, a group CFO), each with
    // its own password. Check the password against every account with this email, not just the first.
    const candidates = await db.User.find(query).populate('roleId').populate('tenantId');
    const matches: any[] = [];
    for (const candidate of candidates) {
      if (await verifyPassword(password, candidate.passwordHash)) matches.push(candidate);
    }
    if (candidates.length === 0) {
      // same work as a real check, so a missing email doesn't answer faster than a wrong password
      await verifyPassword(password, await dummyHash());
    }
    if (matches.length === 0) {
      throw new UnauthorizedError('Invalid credentials');
    }
    // An account that was switched off doesn't need a choice; only offer the ones that can sign in.
    if (matches.length > 1 && matches.some((m) => m.status === 'ACTIVE')) {
      for (let i = matches.length - 1; i >= 0; i--) if (matches[i].status !== 'ACTIVE') matches.splice(i, 1);
    }
    if (matches.length > 1) {
      // The same password works in several companies: let the person pick one.
      throw new AppError('Choose which company to sign in to', 409, {
        code: 'CHOOSE_COMPANY',
        companies: matches.map((m) => ({ tenantId: String((m.tenantId as any)._id), name: (m.tenantId as any).name })),
      });
    }
    const user = matches[0];

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedError('Account is not active');
    }

    await assertTenantAccess(String((user.tenantId as any)._id));

    const role = user.roleId as any;
    const tenant = user.tenantId as any;

    // Generate tokens
    const payload = {
      sub: user._id.toString(),
      email: user.email,
      tenantId: tenant._id.toString(),
      role: role.name,
    };

    const accessToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn,
      jwtid: randomUUID(), // keeps tokens unique when one user signs in twice in the same second
    } as jwt.SignOptions);

    const refreshToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.refreshExpiresIn,
      jwtid: randomUUID(), // keeps tokens unique when one user signs in twice in the same second
    } as jwt.SignOptions);

    // Create session
    await db.Session.create({
      userId: user._id,
      token: accessToken,
      refreshToken,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    // Update last login
    await db.User.updateOne(
      { _id: user._id },
      {
        lastLoginAt: new Date(),
        lastLoginIp: req.ip,
      }
    );

    // Audit log
    await db.AuditLog.create({
      tenantId: tenant._id,
      userId: user._id,
      action: 'LOGIN',
      entityType: 'user',
      entityId: user._id.toString(),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    const sanitizedUser = {
      id: user._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      avatar: user.avatar,
      status: user.status,
      tenantId: tenant._id,
      role: {
        id: role._id,
        name: role.name,
        permissions: role.permissions,
      },
      tenant: {
        id: tenant._id,
        name: tenant.name,
        domain: tenant.domain,
      },
      employee: user.employeeId ? { id: String(user.employeeId) } : undefined,
    };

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
 */
router.post(
  '/register',
  validate([
    body('email').isEmail().normalizeEmail(),
    body('password')
      .isLength({ min: 8 })
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])/),
    body('firstName').notEmpty().trim(),
    body('lastName').notEmpty().trim(),
    body('tenantId').optional().isMongoId(),
  ]),
  async (req, res) => {
    const { email, password, firstName, lastName } = req.body;

    // The sign-up form doesn't know the tenant id, so fall back to the
    // organization whose domain matches the email address.
    const emailDomain = String(email).split('@')[1]?.toLowerCase();
    // Self sign-up only reaches the company that owns the email's domain. Knowing a company's id
    // is not enough: anyone else needs an invitation from that company's admin.
    const tenant = emailDomain ? await db.Tenant.findOne({ domain: emailDomain, isActive: true, deletedAt: null }) : null;
    if (tenant && req.body.tenantId && String(req.body.tenantId) !== String(tenant._id)) {
      throw new BadRequestError('This email address belongs to a different organization.');
    }

    if (!tenant) {
      throw new BadRequestError(
        'No organization is set up for this email domain. Ask your administrator for an invitation.',
      );
    }
    const tenantId = tenant._id;

    // Check existing user
    const existingUser = await db.User.findOne({ email, tenantId });

    if (existingUser) {
      throw new BadRequestError('Email already registered');
    }

    // Get or create default role
    let role = await db.Role.findOne({ tenantId, name: 'Employee' });

    if (!role) {
      role = await db.Role.create({
        tenantId,
        name: 'Employee',
        permissions: ['read:self', 'update:self'],
        isSystem: true,
      });
    }

    const passwordHash = await hashPassword(password, config.security.bcryptRounds);

    const user = await db.User.create({
      tenantId,
      email,
      passwordHash,
      firstName,
      lastName,
      roleId: role._id,
      status: 'PENDING',
    });

    const sanitizedUser = {
      id: user._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      tenantId: user.tenantId,
    };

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
 */
router.post(
  '/refresh',
  validate([body('refreshToken').notEmpty()]),
  async (req, res) => {
    const { refreshToken } = req.body;

    try {
      const decoded = jwt.verify(refreshToken, config.jwt.secret) as any;

      const session = await db.Session.findOne({
        refreshToken,
        userId: decoded.sub,
      }).populate({
        path: 'userId',
        populate: { path: 'roleId' },
      });

      if (!session || session.expiresAt < new Date()) {
        throw new UnauthorizedError('Invalid refresh token');
      }

      const user = session.userId as any;
      if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
        throw new UnauthorizedError('Invalid refresh token');
      }
      if (!(await tenantAccess(String(user.tenantId))).allowed) {
        throw new UnauthorizedError('Invalid refresh token');
      }
      const role = user.roleId as any;

      const payload = {
        sub: user._id.toString(),
        email: user.email,
        tenantId: user.tenantId.toString(),
        role: role.name,
      };

      const newAccessToken = jwt.sign(payload, config.jwt.secret, {
        expiresIn: config.jwt.expiresIn,
      jwtid: randomUUID(), // keeps tokens unique when one user signs in twice in the same second
      } as jwt.SignOptions);

      const newRefreshToken = jwt.sign(payload, config.jwt.secret, {
        expiresIn: config.jwt.refreshExpiresIn,
      jwtid: randomUUID(), // keeps tokens unique when one user signs in twice in the same second
      } as jwt.SignOptions);

      await db.Session.updateOne(
        { _id: session._id },
        {
          token: newAccessToken,
          refreshToken: newRefreshToken,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        }
      );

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
 */
router.post('/logout', authenticate, async (req: AuthRequest, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');

  await db.Session.deleteMany({
    userId: req.user!.id,
    token,
  });

  await db.AuditLog.create({
    tenantId: req.user!.tenantId,
    userId: req.user!.id,
    action: 'LOGOUT',
    entityType: 'user',
    entityId: req.user!.id,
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
 */
router.get('/me', authenticate, async (req: AuthRequest, res) => {
  const user = await db.User.findById(req.user!.id)
    .populate('roleId')
    .populate('tenantId')
    .populate({
      path: 'employeeId',
      populate: [
        { path: 'departmentId' },
        { path: 'designationId' },
      ],
    });

  if (!user) {
    throw new UnauthorizedError('User not found');
  }

  const role = user.roleId as any;
  const tenant = user.tenantId as any;
  const employee = user.employeeId as any;

  const sanitizedUser = {
    id: user._id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    avatar: user.avatar,
    phone: user.phone,
    status: user.status,
    tenantId: tenant._id,
    role: {
      id: role._id,
      name: role.name,
      permissions: role.permissions,
    },
    tenant: {
      id: tenant._id,
      name: tenant.name,
      domain: tenant.domain,
      settings: tenant.settings,
    },
    employee: employee ? {
      id: employee._id,
      employeeNumber: employee.employeeNumber,
      department: employee.departmentId,
      designation: employee.designationId,
      status: employee.status,
      hireDate: employee.hireDate,
      dateOfBirth: employee.dateOfBirth,
      mobilePhone: employee.mobilePhone || employee.phone,
      currentAddress: employee.currentAddress || null,
      emergencyContact: employee.emergencyContact || null,
    } : null,
  };

  res.json(sanitizedUser);
});

/**
 * @swagger
 * /auth/profile:
 *   patch:
 *     tags: [Auth]
 *     summary: Update the signed-in user's own name, phone and avatar
 */
router.patch(
  '/profile',
  authenticate,
  validate([
    body('firstName').optional().notEmpty().trim(),
    body('lastName').optional().notEmpty().trim(),
    body('phone').optional().trim(),
    body('avatar').optional().trim(),
    body('address').optional().isObject(),
    body('emergencyContact').optional().isObject(),
  ]),
  async (req: AuthRequest, res) => {
    const updates: Record<string, string> = {};
    for (const field of ['firstName', 'lastName', 'phone', 'avatar']) {
      if (typeof req.body[field] === 'string') updates[field] = req.body[field];
    }

    // The person's own contact details on their employee record (never pay, bank or job fields).
    if (req.user!.employeeId) {
      const text = (v: unknown, max = 120) => String(v ?? '').trim().slice(0, max);
      const current = await db.Employee.findOne({ _id: req.user!.employeeId, tenantId: req.user!.tenantId })
        .select('currentAddress emergencyContact')
        .lean();
      const employeeSet: Record<string, unknown> = {};
      if (typeof req.body.phone === 'string') employeeSet.mobilePhone = text(req.body.phone, 30);
      if (current && req.body.address && typeof req.body.address === 'object') {
        const address: Record<string, string> = { ...((current.currentAddress as any) || {}) };
        for (const f of ['line1', 'line2', 'city', 'state', 'country', 'postalCode']) {
          if (req.body.address[f] !== undefined) address[f] = text(req.body.address[f]);
        }
        employeeSet.currentAddress = address;
      }
      if (current && req.body.emergencyContact && typeof req.body.emergencyContact === 'object') {
        const contact: Record<string, string> = { ...((current.emergencyContact as any) || {}) };
        for (const f of ['name', 'phone', 'relation']) {
          if (req.body.emergencyContact[f] !== undefined) contact[f] = text(req.body.emergencyContact[f], f === 'phone' ? 30 : 120);
        }
        employeeSet.emergencyContact = contact;
      }
      if (current && Object.keys(employeeSet).length) {
        await db.Employee.updateOne({ _id: req.user!.employeeId, tenantId: req.user!.tenantId }, { $set: employeeSet });
      }
    }

    const user = await db.User.findByIdAndUpdate(req.user!.id, updates, { new: true })
      .populate('roleId')
      .populate('tenantId');
    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    const role = user.roleId as any;
    const tenant = user.tenantId as any;
    res.json({
      user: {
        id: user._id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        avatar: user.avatar,
        phone: user.phone,
        status: user.status,
        tenantId: tenant._id,
        role: { id: role._id, name: role.name, permissions: role.permissions },
        tenant: { id: tenant._id, name: tenant.name, domain: tenant.domain },
        employee: user.employeeId ? { id: String(user.employeeId) } : undefined,
      },
    });
  },
);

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
    body('tenantId').optional(),
  ]),
  async (req, res) => {
    const { email, tenantId } = req.body;

    // The same address can sign in to more than one company, so every active account
    // with it gets its own link. Only a hash of the token is stored.
    const query: Record<string, any> = { email, status: 'ACTIVE', deletedAt: null };
    if (tenantId) {
      query.tenantId = tenantId;
    }

    const users = await db.User.find(query).limit(10);
    for (const user of users) {
      const resetToken = nanoid(32);
      const resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000);
      await db.User.updateOne(
        { _id: user._id },
        { resetToken: hashResetToken(resetToken), resetTokenExpiry }
      );
      try {
        await emailService.sendPasswordResetEmail(user.email, user.firstName || '', resetToken);
      } catch (err) {
        logger.error('Password reset email failed', { userId: String(user._id) });
      }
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
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])/),
  ]),
  async (req, res) => {
    const { token, password } = req.body;

    const user = await db.User.findOne({
      resetToken: hashResetToken(String(token)),
      resetTokenExpiry: { $gt: new Date() },
      status: 'ACTIVE',
      deletedAt: null,
    });

    if (!user) {
      throw new BadRequestError('Invalid or expired reset token');
    }

    const passwordHash = await hashPassword(password, config.security.bcryptRounds);

    await db.User.updateOne(
      { _id: user._id },
      {
        passwordHash,
        passwordChangedAt: new Date(),
        resetToken: null,
        resetTokenExpiry: null,
      }
    );

    await db.Session.deleteMany({ userId: user._id });

    await db.AuditLog.create({
      tenantId: user.tenantId,
      userId: user._id,
      action: 'PASSWORD_CHANGE',
      entityType: 'user',
      entityId: user._id.toString(),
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
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])/),
  ]),
  async (req: AuthRequest, res) => {
    const { currentPassword, newPassword } = req.body;

    const user = await db.User.findById(req.user!.id);

    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    const isValid = await verifyPassword(currentPassword, user.passwordHash);
    if (!isValid) {
      throw new BadRequestError('Current password is incorrect');
    }

    const passwordHash = await hashPassword(newPassword, config.security.bcryptRounds);

    await db.User.updateOne(
      { _id: user._id },
      { passwordHash, passwordChangedAt: new Date() }
    );

    // Sign out every other device, then give this one fresh tokens.
    await db.Session.deleteMany({ userId: user._id });
    const payload = {
      sub: user._id.toString(),
      email: user.email,
      tenantId: String(user.tenantId),
      role: req.user!.role.name,
    };
    const accessToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn,
      jwtid: randomUUID(),
    } as jwt.SignOptions);
    const refreshToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.refreshExpiresIn,
      jwtid: randomUUID(),
    } as jwt.SignOptions);
    await db.Session.create({
      userId: user._id,
      token: accessToken,
      refreshToken,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    await db.AuditLog.create({
      tenantId: user.tenantId,
      userId: user._id,
      action: 'PASSWORD_CHANGE',
      entityType: 'user',
      entityId: user._id.toString(),
    });

    res.json({ message: 'Password changed successfully', accessToken, refreshToken });
  },
);

export default router;
