import { Router } from 'express';
import { body, query } from 'express-validator';
import { prisma, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';

const router = Router();

router.use(authenticate);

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

  const where: any = {
    tenantId: req.user!.tenantId,
    isActive: true,
  };

  if (category) where.category = category;
  if (search) {
    where.OR = [
      { title: { contains: search as string, mode: 'insensitive' } },
      { content: { contains: search as string, mode: 'insensitive' } },
    ];
  }

  const policies = await prisma.policy.findMany({
    where,
    orderBy: [{ category: 'asc' }, { title: 'asc' }],
  });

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
  const policy = await prisma.policy.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
    },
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

    const policy = await prisma.policy.create({
      data: {
        tenantId: req.user!.tenantId,
        title,
        content,
        category,
        version: version || '1.0',
        effectiveDate: effectiveDate ? new Date(effectiveDate) : new Date(),
        attachments: attachments || [],
        createdById: req.user!.id,
        isActive: true,
      },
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
    const policy = await prisma.policy.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    const { title, content, category, effectiveDate, version, attachments, isActive } = req.body;

    const updated = await prisma.policy.update({
      where: { id: req.params.id },
      data: {
        title,
        content,
        category,
        effectiveDate: effectiveDate ? new Date(effectiveDate) : undefined,
        version,
        attachments,
        isActive,
        updatedAt: new Date(),
      },
    });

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

    const where: any = {
      tenantId: req.user!.tenantId,
      OR: [
        { publishAt: null },
        { publishAt: { lte: new Date() } },
      ],
    };

    if (type) where.type = type;
    if (priority) where.priority = priority;
    if (isActive !== undefined) {
      where.isActive = isActive === 'true';
      if (isActive === 'true') {
        where.OR = [
          { expiresAt: null },
          { expiresAt: { gt: new Date() } },
        ];
      }
    }

    // Filter by target audience
    const employeeId = req.user!.employeeId;
    if (employeeId) {
      const employee = await prisma.employee.findUnique({
        where: { id: employeeId },
        select: { departmentId: true, locationId: true },
      });

      if (employee) {
        where.AND = [
          {
            OR: [
              { targetAudience: 'ALL' },
              { targetDepartments: { has: employee.departmentId } },
              { targetLocations: { has: employee.locationId } },
            ],
          },
        ];
      }
    }

    const result = await paginate(
      prisma.announcement,
      {
        where,
        orderBy: [{ isPinned: 'desc' }, { priority: 'desc' }, { publishAt: 'desc' }],
        include: {
          author: {
            select: { id: true, firstName: true, lastName: true },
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
 * /announcements/{id}:
 *   get:
 *     tags: [Announcements]
 *     summary: Get announcement by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', async (req: AuthRequest, res) => {
  const announcement = await prisma.announcement.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
    },
    include: {
      author: {
        select: { id: true, firstName: true, lastName: true },
      },
    },
  });

  if (!announcement) {
    throw new NotFoundError('Announcement not found');
  }

  // Track view
  await prisma.announcement.update({
    where: { id: req.params.id },
    data: {
      viewCount: { increment: 1 },
    },
  });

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

    const announcement = await prisma.announcement.create({
      data: {
        tenantId: req.user!.tenantId,
        title,
        content,
        type,
        priority: priority || 'NORMAL',
        targetAudience: targetAudience || 'ALL',
        targetDepartments: targetDepartments || [],
        targetLocations: targetLocations || [],
        publishAt: publishAt ? new Date(publishAt) : new Date(),
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        attachments: attachments || [],
        isPinned: isPinned || false,
        requireAcknowledgment: requireAcknowledgment || false,
        authorId: req.user!.id,
        isActive: true,
      },
      include: {
        author: {
          select: { firstName: true, lastName: true },
        },
      },
    });

    // Send notifications for urgent announcements
    if (type === 'URGENT' || priority === 'HIGH') {
      const targetUsers = await getTargetUsers(
        req.user!.tenantId,
        targetAudience,
        targetDepartments,
        targetLocations,
      );

      for (const userId of targetUsers) {
        await prisma.notification.create({
          data: {
            tenantId: req.user!.tenantId,
            userId,
            type: 'ANNOUNCEMENT',
            title: `${type === 'URGENT' ? '🚨 URGENT: ' : ''}${title}`,
            message: content.substring(0, 200),
            entityType: 'announcement',
            entityId: announcement.id,
            channels: ['in_app', ...(type === 'URGENT' ? ['email'] : [])],
          },
        });
      }
    }

    res.status(201).json(announcement);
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
    const announcement = await prisma.announcement.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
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

    const updated = await prisma.announcement.update({
      where: { id: req.params.id },
      data: {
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
        updatedAt: new Date(),
      },
      include: {
        author: {
          select: { firstName: true, lastName: true },
        },
      },
    });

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
    const announcement = await prisma.announcement.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!announcement) {
      throw new NotFoundError('Announcement not found');
    }

    await prisma.announcement.update({
      where: { id: req.params.id },
      data: {
        isActive: false,
        deletedAt: new Date(),
      },
    });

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
  const announcement = await prisma.announcement.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
      requireAcknowledgment: true,
    },
  });

  if (!announcement) {
    throw new NotFoundError('Announcement not found or does not require acknowledgment');
  }

  const acknowledgments = (announcement.acknowledgments as any[]) || [];
  const alreadyAcked = acknowledgments.some((a) => a.userId === req.user!.id);

  if (alreadyAcked) {
    res.json({ message: 'Already acknowledged' });
    return;
  }

  acknowledgments.push({
    userId: req.user!.id,
    acknowledgedAt: new Date().toISOString(),
  });

  await prisma.announcement.update({
    where: { id: req.params.id },
    data: { acknowledgments },
  });

  res.json({ message: 'Acknowledgment recorded' });
});

// ============ Holidays ============

/**
 * @swagger
 * /announcements/holidays:
 *   get:
 *     tags: [Announcements]
 *     summary: List holidays
 *     security:
 *       - bearerAuth: []
 */
router.get('/calendar/holidays', async (req: AuthRequest, res) => {
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  const holidays = await prisma.holiday.findMany({
    where: {
      tenantId: req.user!.tenantId,
      date: {
        gte: new Date(`${year}-01-01`),
        lte: new Date(`${year}-12-31`),
      },
    },
    orderBy: { date: 'asc' },
  });

  res.json(holidays);
});

/**
 * @swagger
 * /announcements/holidays:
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

    const holiday = await prisma.holiday.create({
      data: {
        tenantId: req.user!.tenantId,
        name,
        date: new Date(date),
        type,
        description,
        isRecurring: isRecurring || false,
        applicableLocations: applicableLocations || [],
      },
    });

    res.status(201).json(holiday);
  },
);

/**
 * @swagger
 * /announcements/holidays/{id}:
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
    const holiday = await prisma.holiday.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!holiday) {
      throw new NotFoundError('Holiday not found');
    }

    await prisma.holiday.delete({
      where: { id: req.params.id },
    });

    res.json({ message: 'Holiday deleted successfully' });
  },
);

// Helper function to get target users
async function getTargetUsers(
  tenantId: string,
  targetAudience: string,
  targetDepartments?: string[],
  targetLocations?: string[],
): Promise<string[]> {
  const where: any = {
    tenantId,
    status: 'ACTIVE',
    employee: { status: 'ACTIVE' },
  };

  if (targetAudience === 'ALL') {
    // No additional filters
  } else if (targetDepartments?.length) {
    where.employee = { ...where.employee, departmentId: { in: targetDepartments } };
  } else if (targetLocations?.length) {
    where.employee = { ...where.employee, locationId: { in: targetLocations } };
  }

  const users = await prisma.user.findMany({
    where,
    select: { id: true },
  });

  return users.map((u) => u.id);
}

export default router;
