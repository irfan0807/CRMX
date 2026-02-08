"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const database_1 = require("../config/database");
const validate_1 = require("../middleware/validate");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
/**
 * @swagger
 * /audit:
 *   get:
 *     tags: [Audit]
 *     summary: List audit logs
 *     security:
 *       - bearerAuth: []
 */
router.get('/', (0, auth_1.requirePermissions)('audit:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const { userId, action, entityType, entityId, startDate, endDate, search } = req.query;
    const where = {
        tenantId: req.user.tenantId,
    };
    if (userId)
        where.userId = userId;
    if (action)
        where.action = action;
    if (entityType)
        where.entityType = entityType;
    if (entityId)
        where.entityId = entityId;
    if (startDate || endDate) {
        where.createdAt = {};
        if (startDate)
            where.createdAt.gte = new Date(startDate);
        if (endDate)
            where.createdAt.lte = new Date(endDate);
    }
    if (search) {
        where.OR = [
            { entityType: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
        ];
    }
    const result = await (0, database_1.paginate)(database_1.prisma.auditLog, {
        where,
        orderBy: { createdAt: 'desc' },
        include: {
            user: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                },
            },
        },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /audit/{id}:
 *   get:
 *     tags: [Audit]
 *     summary: Get audit log by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', (0, auth_1.requirePermissions)('audit:read'), async (req, res) => {
    const auditLog = await database_1.prisma.auditLog.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
        include: {
            user: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                },
            },
        },
    });
    if (!auditLog) {
        throw new errorHandler_1.NotFoundError('Audit log not found');
    }
    res.json(auditLog);
});
/**
 * @swagger
 * /audit/entity/{entityType}/{entityId}:
 *   get:
 *     tags: [Audit]
 *     summary: Get audit history for entity
 *     security:
 *       - bearerAuth: []
 */
router.get('/entity/:entityType/:entityId', (0, auth_1.requirePermissions)('audit:read'), async (req, res) => {
    const { entityType, entityId } = req.params;
    const logs = await database_1.prisma.auditLog.findMany({
        where: {
            tenantId: req.user.tenantId,
            entityType,
            entityId,
        },
        orderBy: { createdAt: 'desc' },
        include: {
            user: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                },
            },
        },
    });
    res.json(logs);
});
/**
 * @swagger
 * /audit/user/{userId}:
 *   get:
 *     tags: [Audit]
 *     summary: Get audit logs for user
 *     security:
 *       - bearerAuth: []
 */
router.get('/user/:userId', (0, auth_1.requirePermissions)('audit:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const result = await (0, database_1.paginate)(database_1.prisma.auditLog, {
        where: {
            tenantId: req.user.tenantId,
            userId: req.params.userId,
        },
        orderBy: { createdAt: 'desc' },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /audit/summary:
 *   get:
 *     tags: [Audit]
 *     summary: Get audit summary
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/summary', (0, auth_1.requirePermissions)('audit:read'), async (req, res) => {
    const days = parseInt(req.query.days) || 30;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    // Actions by type
    const byAction = await database_1.prisma.auditLog.groupBy({
        by: ['action'],
        where: {
            tenantId: req.user.tenantId,
            createdAt: { gte: startDate },
        },
        _count: true,
    });
    // Actions by entity type
    const byEntityType = await database_1.prisma.auditLog.groupBy({
        by: ['entityType'],
        where: {
            tenantId: req.user.tenantId,
            createdAt: { gte: startDate },
        },
        _count: true,
        orderBy: { _count: { entityType: 'desc' } },
    });
    // Most active users
    const byUser = await database_1.prisma.auditLog.groupBy({
        by: ['userId'],
        where: {
            tenantId: req.user.tenantId,
            createdAt: { gte: startDate },
        },
        _count: true,
        orderBy: { _count: { userId: 'desc' } },
        take: 10,
    });
    const userIds = byUser.map((u) => u.userId);
    const users = await database_1.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, firstName: true, lastName: true, email: true },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));
    const topUsers = byUser.map((u) => ({
        user: userMap.get(u.userId),
        count: u._count,
    }));
    // Daily activity
    const dailyActivity = await database_1.prisma.$queryRaw `
    SELECT 
      DATE("createdAt") as date,
      COUNT(*) as count
    FROM "AuditLog"
    WHERE "tenantId" = ${req.user.tenantId}
      AND "createdAt" >= ${startDate}
    GROUP BY DATE("createdAt")
    ORDER BY date DESC
  `;
    // Total actions
    const total = await database_1.prisma.auditLog.count({
        where: {
            tenantId: req.user.tenantId,
            createdAt: { gte: startDate },
        },
    });
    res.json({
        period: { days, startDate },
        total,
        byAction,
        byEntityType: byEntityType.slice(0, 10),
        topUsers,
        dailyActivity,
    });
});
/**
 * @swagger
 * /audit/security:
 *   get:
 *     tags: [Audit]
 *     summary: Get security-related audit logs
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/security', (0, auth_1.requirePermissions)('audit:read'), async (req, res) => {
    const days = parseInt(req.query.days) || 7;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    const securityActions = ['LOGIN', 'LOGOUT', 'LOGIN_FAILED', 'PASSWORD_CHANGE', 'PASSWORD_RESET', 'PERMISSION_CHANGE'];
    const logs = await database_1.prisma.auditLog.findMany({
        where: {
            tenantId: req.user.tenantId,
            action: { in: securityActions },
            createdAt: { gte: startDate },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
            user: {
                select: { id: true, firstName: true, lastName: true, email: true },
            },
        },
    });
    // Failed logins
    const failedLogins = await database_1.prisma.auditLog.count({
        where: {
            tenantId: req.user.tenantId,
            action: 'LOGIN_FAILED',
            createdAt: { gte: startDate },
        },
    });
    // Password changes
    const passwordChanges = await database_1.prisma.auditLog.count({
        where: {
            tenantId: req.user.tenantId,
            action: { in: ['PASSWORD_CHANGE', 'PASSWORD_RESET'] },
            createdAt: { gte: startDate },
        },
    });
    // Unique login IPs
    const uniqueIPs = await database_1.prisma.auditLog.groupBy({
        by: ['ipAddress'],
        where: {
            tenantId: req.user.tenantId,
            action: 'LOGIN',
            createdAt: { gte: startDate },
            ipAddress: { not: null },
        },
        _count: true,
    });
    res.json({
        period: { days, startDate },
        recentSecurityLogs: logs,
        summary: {
            failedLogins,
            passwordChanges,
            uniqueIPs: uniqueIPs.length,
        },
    });
});
/**
 * @swagger
 * /audit/export:
 *   get:
 *     tags: [Audit]
 *     summary: Export audit logs
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/export', (0, auth_1.requirePermissions)('audit:read'), async (req, res) => {
    const { startDate, endDate, format } = req.query;
    const where = {
        tenantId: req.user.tenantId,
    };
    if (startDate || endDate) {
        where.createdAt = {};
        if (startDate)
            where.createdAt.gte = new Date(startDate);
        if (endDate)
            where.createdAt.lte = new Date(endDate);
    }
    const logs = await database_1.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 10000, // Limit export
        include: {
            user: {
                select: { firstName: true, lastName: true, email: true },
            },
        },
    });
    if (format === 'csv') {
        // Generate CSV
        const headers = ['Timestamp', 'User', 'Action', 'Entity Type', 'Entity ID', 'IP Address', 'Description'];
        const rows = logs.map((log) => [
            log.createdAt.toISOString(),
            log.user ? `${log.user.firstName} ${log.user.lastName}` : 'System',
            log.action,
            log.entityType,
            log.entityId || '',
            log.ipAddress || '',
            log.description || '',
        ]);
        const csv = [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n');
        res.setHeader('Content-Disposition', 'attachment; filename="audit_logs.csv"');
        res.setHeader('Content-Type', 'text/csv');
        res.send(csv);
    }
    else {
        // Return JSON
        res.json(logs);
    }
});
/**
 * @swagger
 * /audit/notifications:
 *   get:
 *     tags: [Audit]
 *     summary: Get user notifications
 *     security:
 *       - bearerAuth: []
 */
router.get('/notifications', async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const { unreadOnly } = req.query;
    const where = {
        userId: req.user.id,
    };
    if (unreadOnly === 'true') {
        where.readAt = null;
    }
    const result = await (0, database_1.paginate)(database_1.prisma.notification, {
        where,
        orderBy: { createdAt: 'desc' },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /audit/notifications/{id}/read:
 *   post:
 *     tags: [Audit]
 *     summary: Mark notification as read
 *     security:
 *       - bearerAuth: []
 */
router.post('/notifications/:id/read', async (req, res) => {
    const notification = await database_1.prisma.notification.findFirst({
        where: {
            id: req.params.id,
            userId: req.user.id,
        },
    });
    if (!notification) {
        throw new errorHandler_1.NotFoundError('Notification not found');
    }
    await database_1.prisma.notification.update({
        where: { id: req.params.id },
        data: { readAt: new Date() },
    });
    res.json({ message: 'Notification marked as read' });
});
/**
 * @swagger
 * /audit/notifications/read-all:
 *   post:
 *     tags: [Audit]
 *     summary: Mark all notifications as read
 *     security:
 *       - bearerAuth: []
 */
router.post('/notifications/read-all', async (req, res) => {
    await database_1.prisma.notification.updateMany({
        where: {
            userId: req.user.id,
            readAt: null,
        },
        data: { readAt: new Date() },
    });
    res.json({ message: 'All notifications marked as read' });
});
/**
 * @swagger
 * /audit/notifications/unread-count:
 *   get:
 *     tags: [Audit]
 *     summary: Get unread notification count
 *     security:
 *       - bearerAuth: []
 */
router.get('/notifications/unread-count', async (req, res) => {
    const count = await database_1.prisma.notification.count({
        where: {
            userId: req.user.id,
            readAt: null,
        },
    });
    res.json({ count });
});
exports.default = router;
//# sourceMappingURL=audit.routes.js.map