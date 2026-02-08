"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const nanoid_1 = require("nanoid");
const database_1 = require("../config/database");
const config_1 = require("../config");
const validate_1 = require("../middleware/validate");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const router = (0, express_1.Router)();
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
router.post('/login', (0, validate_1.validate)([
    (0, express_validator_1.body)('email').isEmail().normalizeEmail(),
    (0, express_validator_1.body)('password').isLength({ min: 6 }),
    (0, express_validator_1.body)('tenantId').notEmpty(),
]), async (req, res) => {
    const { email, password, tenantId } = req.body;
    const user = await database_1.prisma.user.findFirst({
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
        throw new errorHandler_1.UnauthorizedError('Invalid credentials');
    }
    if (user.status !== 'ACTIVE') {
        throw new errorHandler_1.UnauthorizedError('Account is not active');
    }
    const isPasswordValid = await bcryptjs_1.default.compare(password, user.passwordHash);
    if (!isPasswordValid) {
        throw new errorHandler_1.UnauthorizedError('Invalid credentials');
    }
    // Generate tokens
    const payload = {
        sub: user.id,
        email: user.email,
        tenantId: user.tenantId,
        role: user.role.name,
    };
    const accessToken = jsonwebtoken_1.default.sign(payload, config_1.config.jwt.secret, {
        expiresIn: config_1.config.jwt.expiresIn,
    });
    const refreshToken = jsonwebtoken_1.default.sign(payload, config_1.config.jwt.secret, {
        expiresIn: config_1.config.jwt.refreshExpiresIn,
    });
    // Create session
    await database_1.prisma.session.create({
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
    await database_1.prisma.user.update({
        where: { id: user.id },
        data: {
            lastLoginAt: new Date(),
            lastLoginIp: req.ip,
        },
    });
    // Audit log
    await database_1.prisma.auditLog.create({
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
});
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
router.post('/register', (0, validate_1.validate)([
    (0, express_validator_1.body)('email').isEmail().normalizeEmail(),
    (0, express_validator_1.body)('password')
        .isLength({ min: 8 })
        .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/),
    (0, express_validator_1.body)('firstName').notEmpty().trim(),
    (0, express_validator_1.body)('lastName').notEmpty().trim(),
    (0, express_validator_1.body)('tenantId').notEmpty(),
]), async (req, res) => {
    const { email, password, firstName, lastName, tenantId } = req.body;
    // Check tenant
    const tenant = await database_1.prisma.tenant.findUnique({
        where: { id: tenantId },
    });
    if (!tenant) {
        throw new errorHandler_1.BadRequestError('Invalid tenant');
    }
    // Check existing user
    const existingUser = await database_1.prisma.user.findFirst({
        where: { email, tenantId },
    });
    if (existingUser) {
        throw new errorHandler_1.BadRequestError('Email already registered');
    }
    // Get or create default role
    let role = await database_1.prisma.role.findFirst({
        where: { tenantId, name: 'Employee' },
    });
    if (!role) {
        role = await database_1.prisma.role.create({
            data: {
                tenantId,
                name: 'Employee',
                permissions: ['read:self', 'update:self'],
                isSystem: true,
            },
        });
    }
    const passwordHash = await bcryptjs_1.default.hash(password, config_1.config.security.bcryptRounds);
    const user = await database_1.prisma.user.create({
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
});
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
router.post('/refresh', (0, validate_1.validate)([(0, express_validator_1.body)('refreshToken').notEmpty()]), async (req, res) => {
    const { refreshToken } = req.body;
    try {
        const decoded = jsonwebtoken_1.default.verify(refreshToken, config_1.config.jwt.secret);
        const session = await database_1.prisma.session.findFirst({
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
            throw new errorHandler_1.UnauthorizedError('Invalid refresh token');
        }
        const payload = {
            sub: session.user.id,
            email: session.user.email,
            tenantId: session.user.tenantId,
            role: session.user.role.name,
        };
        const newAccessToken = jsonwebtoken_1.default.sign(payload, config_1.config.jwt.secret, {
            expiresIn: config_1.config.jwt.expiresIn,
        });
        const newRefreshToken = jsonwebtoken_1.default.sign(payload, config_1.config.jwt.secret, {
            expiresIn: config_1.config.jwt.refreshExpiresIn,
        });
        await database_1.prisma.session.update({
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
    }
    catch (error) {
        throw new errorHandler_1.UnauthorizedError('Invalid refresh token');
    }
});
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
router.post('/logout', auth_1.authenticate, async (req, res) => {
    const token = req.headers.authorization?.replace('Bearer ', '');
    await database_1.prisma.session.deleteMany({
        where: {
            userId: req.user.id,
            token,
        },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'LOGOUT',
            entityType: 'user',
            entityId: req.user.id,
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
router.get('/me', auth_1.authenticate, async (req, res) => {
    const user = await database_1.prisma.user.findUnique({
        where: { id: req.user.id },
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
        throw new errorHandler_1.UnauthorizedError('User not found');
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
router.post('/forgot-password', (0, validate_1.validate)([
    (0, express_validator_1.body)('email').isEmail().normalizeEmail(),
    (0, express_validator_1.body)('tenantId').notEmpty(),
]), async (req, res) => {
    const { email, tenantId } = req.body;
    const user = await database_1.prisma.user.findFirst({
        where: { email, tenantId },
    });
    if (user) {
        const resetToken = (0, nanoid_1.nanoid)(32);
        const resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000);
        await database_1.prisma.user.update({
            where: { id: user.id },
            data: { resetToken, resetTokenExpiry },
        });
        // TODO: Send email
    }
    res.json({
        message: 'If your email is registered, you will receive a password reset link.',
    });
});
/**
 * @swagger
 * /auth/reset-password:
 *   post:
 *     tags: [Auth]
 *     summary: Reset password with token
 */
router.post('/reset-password', (0, validate_1.validate)([
    (0, express_validator_1.body)('token').notEmpty(),
    (0, express_validator_1.body)('password')
        .isLength({ min: 8 })
        .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/),
]), async (req, res) => {
    const { token, password } = req.body;
    const user = await database_1.prisma.user.findFirst({
        where: {
            resetToken: token,
            resetTokenExpiry: { gt: new Date() },
        },
    });
    if (!user) {
        throw new errorHandler_1.BadRequestError('Invalid or expired reset token');
    }
    const passwordHash = await bcryptjs_1.default.hash(password, config_1.config.security.bcryptRounds);
    await database_1.prisma.user.update({
        where: { id: user.id },
        data: {
            passwordHash,
            resetToken: null,
            resetTokenExpiry: null,
        },
    });
    await database_1.prisma.session.deleteMany({
        where: { userId: user.id },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: user.tenantId,
            userId: user.id,
            action: 'PASSWORD_CHANGE',
            entityType: 'user',
            entityId: user.id,
        },
    });
    res.json({ message: 'Password reset successfully' });
});
/**
 * @swagger
 * /auth/change-password:
 *   post:
 *     tags: [Auth]
 *     summary: Change password (authenticated)
 *     security:
 *       - bearerAuth: []
 */
router.post('/change-password', auth_1.authenticate, (0, validate_1.validate)([
    (0, express_validator_1.body)('currentPassword').notEmpty(),
    (0, express_validator_1.body)('newPassword')
        .isLength({ min: 8 })
        .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/),
]), async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const user = await database_1.prisma.user.findUnique({
        where: { id: req.user.id },
    });
    if (!user) {
        throw new errorHandler_1.UnauthorizedError('User not found');
    }
    const isValid = await bcryptjs_1.default.compare(currentPassword, user.passwordHash);
    if (!isValid) {
        throw new errorHandler_1.BadRequestError('Current password is incorrect');
    }
    const passwordHash = await bcryptjs_1.default.hash(newPassword, config_1.config.security.bcryptRounds);
    await database_1.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: user.tenantId,
            userId: user.id,
            action: 'PASSWORD_CHANGE',
            entityType: 'user',
            entityId: user.id,
        },
    });
    res.json({ message: 'Password changed successfully' });
});
exports.default = router;
//# sourceMappingURL=auth.routes.js.map