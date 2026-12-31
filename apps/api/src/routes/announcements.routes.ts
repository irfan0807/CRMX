import { Router } from 'express';
import { body, query } from 'express-validator';
import { Policy, Announcement, Holiday, Employee, Notification, User, Department } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, hasPermission, AuthRequest } from '../middleware/auth';
import { assertInCompany } from '../services/access-scope';
import { NotFoundError } from '../middleware/errorHandler';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

const AUTHOR_SUMMARY = { path: 'author', select: 'firstName lastName' };

/**
 * Which announcements someone sees: published, not expired, not taken down, and addressed to them.
 * People who write announcements also see scheduled and expired ones. Deleted ones are gone for all.
 */
async function visibleAnnouncements(req: AuthRequest): Promise<Record<string, any>> {
  const base: Record<string, any> = { tenantId: req.user!.tenantId, deletedAt: null };
  if (hasPermission(req, 'announcements:manage')) return base;
  const now = new Date();
  const conditions: Record<string, any>[] = [
    { $or: [{ publishAt: null }, { publishAt: { $lte: now } }] },
    { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
  ];
  const audience: Record<string, any>[] = [{ targetAudience: 'ALL' }];
  const employee = req.user!.employeeId
    ? await Employee.findOne({ _id: req.user!.employeeId, tenantId: req.user!.tenantId }).select('departmentId locationId').lean()
    : null;
  if (employee?.departmentId) audience.push({ targetDepartments: employee.departmentId });
  if (employee?.locationId) audience.push({ targetLocations: employee.locationId });
  conditions.push({ $or: audience });
  return { ...base, isActive: true, $and: conditions };
}

async function assertDepartments(req: AuthRequest, ids: unknown) {
  for (const id of Array.isArray(ids) ? ids : []) await assertInCompany(Department, req.user!.tenantId, id || 'none', 'Department');
}

// ============ Policies ============

/**
 * @swagger
 * /announcements/policies:
 *   get:
 *     tags: [Announcements]
 *     summary: List company policies
 *     security:
 *       - bearerAuth: []
 */
router.get('/policies', async (req: AuthRequest, res) => {
  const { category, search } = req.query;

  const where: Record<string, any> = {
    tenantId: req.user!.tenantId,
    isActive: true,
  };

  if (category) where.category = category;
  if (search) {
    const pattern = new RegExp(escapeRegex(search as string), 'i');
    where.$or = [{ title: pattern }, { content: pattern }];
  }

  const policies = await Policy.find(where).sort({ category: 1, title: 1 });

  res.json(policies);
});

/**
 * @swagger
 * /announcements/policies/{id}:
 *   get:
 *     tags: [Announcements]
 *     summary: Get policy by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/policies/:id', async (req: AuthRequest, res) => {
  const policy = await Policy.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  });

  if (!policy) {
    throw new NotFoundError('Policy not found');
  }

  res.json(policy);
});

/**
 * @swagger
 * /announcements/policies:
 *   post:
 *     tags: [Announcements]
 *     summary: Create policy
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/policies',
  requirePermissions('policies:manage'),
  validate([
    body('title').notEmpty().trim(),
    body('content').notEmpty(),
    body('category').isIn([
      'HR',
      'FINANCE',
      'IT',
      'OPERATIONS',
      'COMPLIANCE',
      'SAFETY',
      'GENERAL',
    ]),
  ]),
  async (req: AuthRequest, res) => {
    const { title, content, category, effectiveDate, version, attachments } = req.body;

    const policy = await Policy.create({
      tenantId: req.user!.tenantId,
      title,
      content,
      category,
      version: version || '1.0',
      effectiveDate: effectiveDate ? new Date(effectiveDate) : new Date(),
      attachments: attachments || [],
      createdById: req.user!.id,
      isActive: true,
    });

    res.status(201).json(policy);
  },
);

/**
 * @swagger
 * /announcements/policies/{id}:
 *   put:
 *     tags: [Announcements]
 *     summary: Update policy
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/policies/:id',
  requirePermissions('policies:manage'),
  async (req: AuthRequest, res) => {
    const policy = await Policy.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
    });

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    const { title, content, category, effectiveDate, version, attachments, isActive } = req.body;

    const updated = await Policy.findByIdAndUpdate(
      req.params.id,
      {
        title,
        content,
        category,
        effectiveDate: effectiveDate ? new Date(effectiveDate) : undefined,
        version,
        attachments,
        isActive,
      },
      { new: true, runValidators: true },
    );

    res.json(updated);
  },
);

// ============ Announcements ============

/**
 * @swagger
 * /announcements:
 *   get:
 *     tags: [Announcements]
 *     summary: List announcements
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { type, priority, isActive } = req.query;
    const where = await visibleAnnouncements(req);

    if (type) where.type = type;
    if (priority) where.priority = priority;
    if (isActive !== undefined && where.isActive === undefined) {
      where.isActive = isActive === 'true';
      if (isActive === 'true') where.$or = [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }];
    }

    const result = await paginate(Announcement, where, page, limit, {
      sort: { isPinned: -1, publishAt: -1 },
      populate: AUTHOR_SUMMARY,
    });

    res.json(result);
  },
);

/**
 * @swagger
 * /announcements/{id}:
 *   get:
 *     tags: [Announcements]
 *     summary: Get announcement by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', async (req: AuthRequest, res) => {
  const announcement = await Announcement.findOne({
    _id: req.params.id,
    ...(await visibleAnnouncements(req)),
  }).populate(AUTHOR_SUMMARY);

  if (!announcement) {
    throw new NotFoundError('Announcement not found');
  }

  // Track view
  await Announcement.updateOne({ _id: req.params.id }, { $inc: { viewCount: 1 } });

  res.json(announcement);
});

/**
 * @swagger
 * /announcements:
 *   post:
 *     tags: [Announcements]
 *     summary: Create announcement
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  requirePermissions('announcements:manage'),
  validate([
    body('title').notEmpty().trim(),
    body('content').notEmpty(),
    body('type').isIn(['GENERAL', 'URGENT', 'EVENT', 'UPDATE', 'CELEBRATION', 'POLICY']),
  ]),
  async (req: AuthRequest, res) => {
    const {
      title,
      content,
      type,
      priority,
      targetAudience,
      targetDepartments,
      targetLocations,
      publishAt,
      expiresAt,
      attachments,
      isPinned,
      requireAcknowledgment,
    } = req.body;

    await assertDepartments(req, targetDepartments);

    const announcement = await Announcement.create({
      tenantId: req.user!.tenantId,
      title,
      content,
      type,
      priority: priority || 'NORMAL',
      targetAudience: targetAudience || 'ALL',
      targetDepartments: targetDepartments || [],
      targetLocations: targetLocations || [],
      publishAt: publishAt ? new Date(publishAt) : new Date(),
      expiresAt: expiresAt ? new Date(expiresAt) : undefined,
      attachments: attachments || [],
      isPinned: isPinned || false,
      requireAcknowledgment: requireAcknowledgment || false,
      authorId: req.user!.id,
      isActive: true,
    });

    // Send notifications for urgent announcements
    if (type === 'URGENT' || priority === 'HIGH') {
      const targetUsers = await getTargetUsers(
        req.user!.tenantId,
        targetAudience || 'ALL',
        targetDepartments,
        targetLocations,
      );

      for (const userId of targetUsers) {
        await Notification.create({
          tenantId: req.user!.tenantId,
          userId,
          type: 'ANNOUNCEMENT',
          title: `${type === 'URGENT' ? '🚨 URGENT: ' : ''}${title}`,
          message: content.substring(0, 200),
          data: {
            entityType: 'announcement',
            entityId: announcement._id,
            channels: ['in_app', ...(type === 'URGENT' ? ['email'] : [])],
          },
        });
      }
    }

    const created = await Announcement.findById(announcement._id).populate({
      path: 'author',
      select: 'firstName lastName',
    });

    res.status(201).json(created);
  },
);

/**
 * @swagger
 * /announcements/{id}:
 *   put:
 *     tags: [Announcements]
 *     summary: Update announcement
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  requirePermissions('announcements:manage'),
  async (req: AuthRequest, res) => {
    const announcement = await Announcement.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    });

    if (!announcement) {
      throw new NotFoundError('Announcement not found');
    }

    const {
      title,
      content,
      type,
      priority,
      targetAudience,
      targetDepartments,
      targetLocations,
      publishAt,
      expiresAt,
      attachments,
      isPinned,
      requireAcknowledgment,
      isActive,
    } = req.body;

    await assertDepartments(req, targetDepartments);

    const updated = await Announcement.findByIdAndUpdate(
      req.params.id,
      {
        title,
        content,
        type,
        priority,
        targetAudience,
        targetDepartments,
        targetLocations,
        publishAt: publishAt ? new Date(publishAt) : undefined,
        expiresAt: expiresAt ? new Date(expiresAt) : undefined,
        attachments,
        isPinned,
        requireAcknowledgment,
        isActive,
      },
      { new: true, runValidators: true },
    ).populate({ path: 'author', select: 'firstName lastName' });

    res.json(updated);
  },
);

/**
 * @swagger
 * /announcements/{id}:
 *   delete:
 *     tags: [Announcements]
 *     summary: Delete announcement
 *     security:
 *       - bearerAuth: []
 */
router.delete(
  '/:id',
  requirePermissions('announcements:manage'),
  async (req: AuthRequest, res) => {
    const announcement = await Announcement.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      deletedAt: null,
    });

    if (!announcement) {
      throw new NotFoundError('Announcement not found');
    }

    // Soft delete
    await Announcement.updateOne(
      { _id: req.params.id },
      { isActive: false, deletedAt: new Date() },
    );

    res.json({ message: 'Announcement deleted successfully' });
  },
);

/**
 * @swagger
 * /announcements/{id}/acknowledge:
 *   post:
 *     tags: [Announcements]
 *     summary: Acknowledge announcement
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/acknowledge', async (req: AuthRequest, res) => {
  const announcement = await Announcement.findOne({
    _id: req.params.id,
    ...(await visibleAnnouncements(req)),
    requireAcknowledgment: true,
  });

  if (!announcement) {
    throw new NotFoundError('Announcement not found or does not require acknowledgment');
  }

  const acknowledgments = [...(announcement.acknowledgments ?? [])];
  const alreadyAcked = acknowledgments.some((a) => a.userId === req.user!.id);

  if (alreadyAcked) {
    res.json({ message: 'Already acknowledged' });
    return;
  }

  acknowledgments.push({
    userId: req.user!.id,
    acknowledgedAt: new Date().toISOString(),
  });

  await Announcement.updateOne({ _id: req.params.id }, { acknowledgments });

  res.json({ message: 'Acknowledgment recorded' });
});

// ============ Holidays ============

/**
 * @swagger
 * /announcements/calendar/holidays:
 *   get:
 *     tags: [Announcements]
 *     summary: List holidays
 *     security:
 *       - bearerAuth: []
 */
router.get('/calendar/holidays', async (req: AuthRequest, res) => {
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  const holidays = await Holiday.find({
    tenantId: req.user!.tenantId,
    date: {
      $gte: new Date(`${year}-01-01`),
      $lte: new Date(`${year}-12-31`),
    },
  }).sort({ date: 1 });

  res.json(holidays);
});

/**
 * @swagger
 * /announcements/calendar/holidays:
 *   post:
 *     tags: [Announcements]
 *     summary: Create holiday
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/calendar/holidays',
  requirePermissions('holidays:manage'),
  validate([
    body('name').notEmpty().trim(),
    body('date').isISO8601(),
    body('type').isIn(['PUBLIC', 'COMPANY', 'OPTIONAL', 'REGIONAL']),
  ]),
  async (req: AuthRequest, res) => {
    const { name, date, type, description, isRecurring, applicableLocations } = req.body;

    const holiday = await Holiday.create({
      tenantId: req.user!.tenantId,
      name,
      date: new Date(date),
      type,
      description,
      isRecurring: isRecurring || false,
      applicableLocations: applicableLocations || [],
    });

    res.status(201).json(holiday);
  },
);

/**
 * @swagger
 * /announcements/calendar/holidays/{id}:
 *   delete:
 *     tags: [Announcements]
 *     summary: Delete holiday
 *     security:
 *       - bearerAuth: []
 */
router.delete(
  '/calendar/holidays/:id',
  requirePermissions('holidays:manage'),
  async (req: AuthRequest, res) => {
    const holiday = await Holiday.findOneAndDelete({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
    });

    if (!holiday) {
      throw new NotFoundError('Holiday not found');
    }

    res.json({ message: 'Holiday deleted successfully' });
  },
);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Helper function to get target users (active employees in the audience, and their user accounts)
async function getTargetUsers(
  tenantId: string,
  targetAudience: string,
  targetDepartments?: string[],
  targetLocations?: string[],
): Promise<string[]> {
  const employeeFilter: Record<string, any> = { tenantId, status: 'ACTIVE', deletedAt: null };

  if (targetAudience === 'ALL') {
    // No additional filters
  } else if (targetDepartments?.length) {
    employeeFilter.departmentId = { $in: targetDepartments };
  } else if (targetLocations?.length) {
    employeeFilter.locationId = { $in: targetLocations };
  }

  const employeeIds = (await Employee.find(employeeFilter).select('_id').lean()).map((e) => e._id);

  const users = await User.find({
    tenantId,
    status: 'ACTIVE',
    employeeId: { $in: employeeIds },
  }).select('_id').lean();

  return users.map((u) => String(u._id));
}

export default router;
