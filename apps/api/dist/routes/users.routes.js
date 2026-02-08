"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const database_1 = require("../config/database");
const config_1 = require("../config");
const validate_1 = require("../middleware/validate");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const router = (0, express_1.Router)();
// All routes require authentication
router.use(auth_1.authenticate);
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
router.get('/', (0, auth_1.requirePermissions)('users:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const search = req.query.search;
    const where = {
        tenantId: req.user.tenantId,
        deletedAt: null,
    };
    if (search) {
        where.OR = [
            { email: { contains: search, mode: 'insensitive' } },
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
        ];
    }
    const result = await (0, database_1.paginate)(database_1.prisma.user, {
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
    }, page, limit);
    // Sanitize passwords
    result.data = result.data.map((user) => {
        const { passwordHash, resetToken, resetTokenExpiry, mfaSecret, ...sanitized } = user;
        return sanitized;
    });
    res.json(result);
});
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
router.get('/:id', (0, auth_1.requirePermissions)('users:read'), async (req, res) => {
    const user = await database_1.prisma.user.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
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
        throw new errorHandler_1.NotFoundError('User not found');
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
router.post('/', (0, auth_1.requirePermissions)('users:create'), (0, validate_1.validate)([
    (0, express_validator_1.body)('email').isEmail().normalizeEmail(),
    (0, express_validator_1.body)('password').isLength({ min: 8 }),
    (0, express_validator_1.body)('firstName').notEmpty().trim(),
    (0, express_validator_1.body)('lastName').notEmpty().trim(),
    (0, express_validator_1.body)('roleId').notEmpty(),
    (0, express_validator_1.body)('phone').optional(),
    (0, express_validator_1.body)('employeeId').optional(),
    (0, express_validator_1.body)('status').optional().isIn(['ACTIVE', 'INACTIVE', 'PENDING', 'SUSPENDED']),
]), async (req, res) => {
    const { email, password, firstName, lastName, roleId, phone, employeeId, status } = req.body;
    // Check existing
    const existing = await database_1.prisma.user.findFirst({
        where: { email, tenantId: req.user.tenantId },
    });
    if (existing) {
        throw new errorHandler_1.BadRequestError('Email already exists');
    }
    // Verify role
    const role = await database_1.prisma.role.findFirst({
        where: { id: roleId, tenantId: req.user.tenantId },
    });
    if (!role) {
        throw new errorHandler_1.BadRequestError('Invalid role');
    }
    const passwordHash = await bcryptjs_1.default.hash(password, config_1.config.security.bcryptRounds);
    const user = await database_1.prisma.user.create({
        data: {
            tenantId: req.user.tenantId,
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
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'CREATE',
            entityType: 'user',
            entityId: user.id,
            newValues: { email, firstName, lastName, roleId },
        },
    });
    const { passwordHash: _, ...sanitized } = user;
    res.status(201).json(sanitized);
});
/**
 * @swagger
 * /users/{id}:
 *   put:
 *     tags: [Users]
 *     summary: Update user
 *     security:
 *       - bearerAuth: []
 */
router.put('/:id', (0, auth_1.requirePermissions)('users:update'), (0, validate_1.validate)([
    (0, express_validator_1.body)('firstName').optional().trim(),
    (0, express_validator_1.body)('lastName').optional().trim(),
    (0, express_validator_1.body)('phone').optional(),
    (0, express_validator_1.body)('roleId').optional(),
    (0, express_validator_1.body)('status').optional().isIn(['ACTIVE', 'INACTIVE', 'PENDING', 'SUSPENDED']),
    (0, express_validator_1.body)('password').optional().isLength({ min: 8 }),
]), async (req, res) => {
    const user = await database_1.prisma.user.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            deletedAt: null,
        },
    });
    if (!user) {
        throw new errorHandler_1.NotFoundError('User not found');
    }
    const updateData = { ...req.body };
    delete updateData.email; // Don't allow email change
    if (updateData.password) {
        updateData.passwordHash = await bcryptjs_1.default.hash(updateData.password, config_1.config.security.bcryptRounds);
        delete updateData.password;
    }
    const updated = await database_1.prisma.user.update({
        where: { id: req.params.id },
        data: updateData,
        include: { role: true },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
            action: 'UPDATE',
            entityType: 'user',
            entityId: updated.id,
            oldValues: user,
            newValues: updateData,
        },
    });
    const { passwordHash, resetToken, resetTokenExpiry, mfaSecret, ...sanitized } = updated;
    res.json(sanitized);
});
/**
 * @swagger
 * /users/{id}:
 *   delete:
 *     tags: [Users]
 *     summary: Delete user (soft delete)
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', (0, auth_1.requirePermissions)('users:delete'), async (req, res) => {
    const user = await database_1.prisma.user.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            deletedAt: null,
        },
    });
    if (!user) {
        throw new errorHandler_1.NotFoundError('User not found');
    }
    await database_1.prisma.user.update({
        where: { id: req.params.id },
        data: { deletedAt: new Date() },
    });
    await database_1.prisma.session.deleteMany({
        where: { userId: req.params.id },
    });
    await database_1.prisma.auditLog.create({
        data: {
            tenantId: req.user.tenantId,
            userId: req.user.id,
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
router.patch('/:id/status', (0, auth_1.requirePermissions)('users:update'), (0, validate_1.validate)([(0, express_validator_1.body)('status').isIn(['ACTIVE', 'INACTIVE', 'PENDING', 'SUSPENDED'])]), async (req, res) => {
    const user = await database_1.prisma.user.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
            deletedAt: null,
        },
    });
    if (!user) {
        throw new errorHandler_1.NotFoundError('User not found');
    }
    const updated = await database_1.prisma.user.update({
        where: { id: req.params.id },
        data: { status: req.body.status },
        select: { id: true, email: true, status: true },
    });
    res.json(updated);
});
exports.default = router;
//# sourceMappingURL=users.routes.js.map