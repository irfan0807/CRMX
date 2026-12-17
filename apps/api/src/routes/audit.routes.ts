import { Router } from 'express';
import { query } from 'express-validator';
import { Types } from 'mongoose';
import { AuditLog, Notification, User } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError } from '../middleware/errorHandler';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

const USER_SUMMARY = { path: 'user', select: 'firstName lastName email' };

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * @swagger
 * /audit:
 *   get:
 *     tags: [Audit]
 *     summary: List audit logs
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  requirePermissions('audit:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const { userId, action, entityType, entityId, startDate, endDate, search } = req.query;

    const where: Record<string, any> = {
      tenantId: req.user!.tenantId,
    };

    if (userId) where.userId = userId;
    if (action) where.action = action;
    if (entityType) where.entityType = entityType;
    if (entityId) where.entityId = entityId;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.$gte = new Date(startDate as string);
      if (endDate) where.createdAt.$lte = new Date(endDate as string);
    }
    if (search) {
      const pattern = new RegExp(escapeRegex(search as string), 'i');
      where.$or = [{ entityType: pattern }, { description: pattern }];
    }

    const result = await paginate(AuditLog, where, page, limit, {
      sort: { createdAt: -1 },
      populate: USER_SUMMARY,
    });

    res.json(result);
  },
);

/**
 * @swagger
 * /audit/notifications:
 *   get:
 *     tags: [Audit]
 *     summary: Get user notifications
 *     security:
 *       - bearerAuth: []
 */
router.get('/notifications', async (req: AuthRequest, res) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const { unreadOnly } = req.query;

  const where: Record<string, any> = {
    userId: req.user!.id,
  };

  if (unreadOnly === 'true') {
    where.read = false;
  }

  const result = await paginate(Notification, where, page, limit, {
    sort: { createdAt: -1 },
  });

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
router.post('/notifications/:id/read', async (req: AuthRequest, res) => {
  const notification = await Notification.findOne({
    _id: req.params.id,
    userId: req.user!.id,
  });

  if (!notification) {
    throw new NotFoundError('Notification not found');
  }

  await Notification.updateOne({ _id: req.params.id }, { read: true, readAt: new Date() });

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
router.post('/notifications/read-all', async (req: AuthRequest, res) => {
  await Notification.updateMany(
    { userId: req.user!.id, read: false },
    { read: true, readAt: new Date() },
  );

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
router.get('/notifications/unread-count', async (req: AuthRequest, res) => {
  const count = await Notification.countDocuments({
    userId: req.user!.id,
    read: false,
  });

  res.json({ count });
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
router.get(
  '/entity/:entityType/:entityId',
  requirePermissions('audit:read'),
  async (req: AuthRequest, res) => {
    const { entityType, entityId } = req.params;

    const logs = await AuditLog.find({
      tenantId: req.user!.tenantId,
      entityType,
      entityId,
    })
      .sort({ createdAt: -1 })
      .populate({ path: 'user', select: 'firstName lastName' });

    res.json(logs);
  },
);

/**
 * @swagger
 * /audit/user/{userId}:
 *   get:
 *     tags: [Audit]
 *     summary: Get audit logs for user
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/user/:userId',
  requirePermissions('audit:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;

    const result = await paginate(
      AuditLog,
      { tenantId: req.user!.tenantId, userId: req.params.userId },
      page,
      limit,
      { sort: { createdAt: -1 } },
    );

    res.json(result);
  },
);

/**
 * @swagger
 * /audit/reports/summary:
 *   get:
 *     tags: [Audit]
 *     summary: Get audit summary
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/summary', requirePermissions('audit:read'), async (req: AuthRequest, res) => {
  const days = parseInt(req.query.days as string) || 30;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const tenantId = new Types.ObjectId(req.user!.tenantId);
  const match = { tenantId, createdAt: { $gte: startDate } };

  // Actions by type
  const byAction = await AuditLog.aggregate([
    { $match: match },
    { $group: { _id: '$action', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);

  // Actions by entity type
  const byEntityType = await AuditLog.aggregate([
    { $match: match },
    { $group: { _id: '$entityType', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 10 },
  ]);

  // Most active users
  const byUser = await AuditLog.aggregate([
    { $match: { ...match, userId: { $ne: null } } },
    { $group: { _id: '$userId', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 10 },
  ]);

  const users = await User.find({ _id: { $in: byUser.map((u) => u._id) } })
    .select('firstName lastName email')
    .lean();
  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const topUsers = byUser.map((u) => ({
    user: userMap.get(String(u._id)),
    count: u.count,
  }));

  // Daily activity
  const dailyActivity = await AuditLog.aggregate([
    { $match: match },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: -1 } },
    { $project: { _id: 0, date: '$_id', count: 1 } },
  ]);

  const total = await AuditLog.countDocuments(match);

  res.json({
    period: { days, startDate },
    total,
    byAction: byAction.map((a) => ({ action: a._id, _count: a.count })),
    byEntityType: byEntityType.map((e) => ({ entityType: e._id, _count: e.count })),
    topUsers,
    dailyActivity,
  });
});

/**
 * @swagger
 * /audit/reports/security:
 *   get:
 *     tags: [Audit]
 *     summary: Get security-related audit logs
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/security', requirePermissions('audit:read'), async (req: AuthRequest, res) => {
  const days = parseInt(req.query.days as string) || 7;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const tenantId = req.user!.tenantId;

  const securityActions = ['LOGIN', 'LOGOUT', 'LOGIN_FAILED', 'PASSWORD_CHANGE', 'PASSWORD_RESET', 'PERMISSION_CHANGE'];

  const logs = await AuditLog.find({
    tenantId,
    action: { $in: securityActions },
    createdAt: { $gte: startDate },
  })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate(USER_SUMMARY);

  const failedLogins = await AuditLog.countDocuments({
    tenantId,
    action: 'LOGIN_FAILED',
    createdAt: { $gte: startDate },
  });

  const passwordChanges = await AuditLog.countDocuments({
    tenantId,
    action: { $in: ['PASSWORD_CHANGE', 'PASSWORD_RESET'] },
    createdAt: { $gte: startDate },
  });

  const uniqueIPs = await AuditLog.aggregate([
    {
      $match: {
        tenantId: new Types.ObjectId(tenantId),
        action: 'LOGIN',
        createdAt: { $gte: startDate },
        ipAddress: { $ne: null },
      },
    },
    { $group: { _id: '$ipAddress' } },
  ]);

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
 * /audit/reports/export:
 *   get:
 *     tags: [Audit]
 *     summary: Export audit logs
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/export', requirePermissions('audit:read'), async (req: AuthRequest, res) => {
  const { startDate, endDate, format } = req.query;

  const where: Record<string, any> = {
    tenantId: req.user!.tenantId,
  };

  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.$gte = new Date(startDate as string);
    if (endDate) where.createdAt.$lte = new Date(endDate as string);
  }

  const logs = await AuditLog.find(where)
    .sort({ createdAt: -1 })
    .limit(10000) // Limit export
    .populate({ path: 'user', select: 'firstName lastName email' });

  if (format === 'csv') {
    // Generate CSV
    const headers = ['Timestamp', 'User', 'Action', 'Entity Type', 'Entity ID', 'IP Address', 'Description'];
    const rows = logs.map((log: any) => [
      log.createdAt.toISOString(),
      log.user ? `${log.user.firstName} ${log.user.lastName}` : 'System',
      log.action,
      log.entityType,
      log.entityId || '',
      log.ipAddress || '',
      log.description || '',
    ]);

    // Quote every cell, double inner quotes, and stop spreadsheet formulas (=, +, -, @) from running.
    const cell = (value: unknown) => {
      let text = String(value ?? '');
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = [headers.join(','), ...rows.map((r) => r.map(cell).join(','))].join('\n');

    res.setHeader('Content-Disposition', 'attachment; filename="audit_logs.csv"');
    res.setHeader('Content-Type', 'text/csv');
    res.send(csv);
  } else {
    res.json(logs);
  }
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
router.get('/:id', requirePermissions('audit:read'), async (req: AuthRequest, res) => {
  const auditLog = await AuditLog.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  }).populate(USER_SUMMARY);

  if (!auditLog) {
    throw new NotFoundError('Audit log not found');
  }

  res.json(auditLog);
});

export default router;
