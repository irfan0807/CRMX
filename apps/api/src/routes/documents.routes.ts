import { Router } from 'express';
import { body, query } from 'express-validator';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { prisma, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';
import { config } from '../config';

const router = Router();

router.use(authenticate);

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${uuidv4()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'image/jpeg',
      'image/png',
      'image/gif',
    ];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new BadRequestError('Invalid file type') as any);
    }
  },
});

/**
 * @swagger
 * /documents:
 *   get:
 *     tags: [Documents]
 *     summary: List documents
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  requirePermissions('documents:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { category, employeeId, search, entityType, entityId } = req.query;

    const where: any = {
      tenantId: req.user!.tenantId,
    };

    if (category) where.category = category;
    if (employeeId) where.employeeId = employeeId;
    if (entityType) where.entityType = entityType;
    if (entityId) where.entityId = entityId;
    if (search) {
      where.OR = [
        { name: { contains: search as string, mode: 'insensitive' } },
        { description: { contains: search as string, mode: 'insensitive' } },
      ];
    }

    const result = await paginate(
      prisma.document,
      {
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          employee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              employeeNumber: true,
            },
          },
          uploadedBy: {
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
 * /documents/my:
 *   get:
 *     tags: [Documents]
 *     summary: Get my documents
 *     security:
 *       - bearerAuth: []
 */
router.get('/my', async (req: AuthRequest, res) => {
  if (!req.user!.employeeId) {
    throw new BadRequestError('No employee profile linked');
  }

  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const { category } = req.query;

  const where: any = {
    employeeId: req.user!.employeeId,
  };

  if (category) where.category = category;

  const result = await paginate(
    prisma.document,
    {
      where,
      orderBy: { createdAt: 'desc' },
    },
    page,
    limit,
  );

  res.json(result);
});

/**
 * @swagger
 * /documents/{id}:
 *   get:
 *     tags: [Documents]
 *     summary: Get document by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/:id', async (req: AuthRequest, res) => {
  const document = await prisma.document.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
    },
    include: {
      employee: {
        select: { id: true, firstName: true, lastName: true },
      },
      uploadedBy: {
        select: { id: true, firstName: true, lastName: true },
      },
    },
  });

  if (!document) {
    throw new NotFoundError('Document not found');
  }

  // Check access
  const isOwner = document.employeeId === req.user!.employeeId;
  const hasPermission = req.user!.role.permissions.includes('documents:read');

  if (!isOwner && !hasPermission) {
    throw new BadRequestError('Not authorized to view this document');
  }

  res.json(document);
});

/**
 * @swagger
 * /documents:
 *   post:
 *     tags: [Documents]
 *     summary: Upload document
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  upload.single('file'),
  validate([
    body('name').notEmpty().trim(),
    body('category').isIn([
      'PERSONAL',
      'CONTRACT',
      'CERTIFICATE',
      'IDENTIFICATION',
      'EDUCATION',
      'MEDICAL',
      'LEGAL',
      'FINANCIAL',
      'PERFORMANCE',
      'TRAINING',
      'OTHER',
    ]),
  ]),
  async (req: AuthRequest, res) => {
    if (!req.file) {
      throw new BadRequestError('File is required');
    }

    const {
      name,
      description,
      category,
      employeeId,
      entityType,
      entityId,
      expiryDate,
      isConfidential,
      tags,
    } = req.body;

    const targetEmployeeId = employeeId || req.user!.employeeId;

    // Verify employee if specified
    if (employeeId) {
      const employee = await prisma.employee.findFirst({
        where: { id: employeeId, tenantId: req.user!.tenantId },
      });

      if (!employee) {
        throw new NotFoundError('Employee not found');
      }

      // Check permission if uploading for another employee
      if (employeeId !== req.user!.employeeId && !req.user!.role.permissions.includes('documents:manage')) {
        throw new BadRequestError('Not authorized to upload for this employee');
      }
    }

    const document = await prisma.document.create({
      data: {
        tenantId: req.user!.tenantId,
        employeeId: targetEmployeeId,
        name,
        description,
        category,
        fileName: req.file.originalname,
        fileType: req.file.mimetype,
        fileSize: req.file.size,
        filePath: req.file.path,
        fileUrl: `/uploads/${req.file.filename}`,
        entityType,
        entityId,
        expiryDate: expiryDate ? new Date(expiryDate) : null,
        isConfidential: isConfidential === 'true',
        tags: tags ? JSON.parse(tags) : [],
        uploadedById: req.user!.id,
        status: 'ACTIVE',
      },
      include: {
        employee: {
          select: { firstName: true, lastName: true },
        },
      },
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        tenantId: req.user!.tenantId,
        userId: req.user!.id,
        action: 'CREATE',
        entityType: 'document',
        entityId: document.id,
        newValues: { name, category, fileName: req.file.originalname },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    });

    res.status(201).json(document);
  },
);

/**
 * @swagger
 * /documents/{id}:
 *   put:
 *     tags: [Documents]
 *     summary: Update document
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:id',
  validate([
    body('name').optional().trim(),
    body('category').optional().isIn([
      'PERSONAL',
      'CONTRACT',
      'CERTIFICATE',
      'IDENTIFICATION',
      'EDUCATION',
      'MEDICAL',
      'LEGAL',
      'FINANCIAL',
      'PERFORMANCE',
      'TRAINING',
      'OTHER',
    ]),
  ]),
  async (req: AuthRequest, res) => {
    const document = await prisma.document.findFirst({
      where: {
        id: req.params.id,
        tenantId: req.user!.tenantId,
      },
    });

    if (!document) {
      throw new NotFoundError('Document not found');
    }

    // Check access
    const isOwner = document.employeeId === req.user!.employeeId;
    const hasPermission = req.user!.role.permissions.includes('documents:manage');

    if (!isOwner && !hasPermission) {
      throw new BadRequestError('Not authorized to update this document');
    }

    const { name, description, category, expiryDate, isConfidential, tags, status } = req.body;

    const updated = await prisma.document.update({
      where: { id: req.params.id },
      data: {
        name,
        description,
        category,
        expiryDate: expiryDate ? new Date(expiryDate) : undefined,
        isConfidential,
        tags,
        status,
        updatedAt: new Date(),
      },
    });

    res.json(updated);
  },
);

/**
 * @swagger
 * /documents/{id}:
 *   delete:
 *     tags: [Documents]
 *     summary: Delete document
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', async (req: AuthRequest, res) => {
  const document = await prisma.document.findFirst({
    where: {
      id: req.params.id,
      tenantId: req.user!.tenantId,
    },
  });

  if (!document) {
    throw new NotFoundError('Document not found');
  }

  // Check access
  const isOwner = document.employeeId === req.user!.employeeId;
  const hasPermission = req.user!.role.permissions.includes('documents:manage');

  if (!isOwner && !hasPermission) {
    throw new BadRequestError('Not authorized to delete this document');
  }

  // Soft delete
  await prisma.document.update({
    where: { id: req.params.id },
    data: {
      status: 'DELETED',
      deletedAt: new Date(),
    },
  });

  // Create audit log
  await prisma.auditLog.create({
    data: {
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'DELETE',
      entityType: 'document',
      entityId: document.id,
      oldValues: { name: document.name, category: document.category },
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    },
  });

  res.json({ message: 'Document deleted successfully' });
});

/**
 * @swagger
 * /documents/bulk:
 *   post:
 *     tags: [Documents]
 *     summary: Upload multiple documents
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/bulk',
  upload.array('files', 10),
  validate([
    body('employeeId').optional(),
    body('category').isIn([
      'PERSONAL',
      'CONTRACT',
      'CERTIFICATE',
      'IDENTIFICATION',
      'EDUCATION',
      'MEDICAL',
      'LEGAL',
      'FINANCIAL',
      'PERFORMANCE',
      'TRAINING',
      'OTHER',
    ]),
  ]),
  async (req: AuthRequest, res) => {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      throw new BadRequestError('At least one file is required');
    }

    const { employeeId, category, entityType, entityId } = req.body;
    const targetEmployeeId = employeeId || req.user!.employeeId;

    const documents = await Promise.all(
      files.map((file) =>
        prisma.document.create({
          data: {
            tenantId: req.user!.tenantId,
            employeeId: targetEmployeeId,
            name: path.parse(file.originalname).name,
            category,
            fileName: file.originalname,
            fileType: file.mimetype,
            fileSize: file.size,
            filePath: file.path,
            fileUrl: `/uploads/${file.filename}`,
            entityType,
            entityId,
            uploadedById: req.user!.id,
            status: 'ACTIVE',
          },
        }),
      ),
    );

    res.status(201).json(documents);
  },
);

/**
 * @swagger
 * /documents/expiring:
 *   get:
 *     tags: [Documents]
 *     summary: Get documents expiring soon
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/expiring', requirePermissions('documents:read'), async (req: AuthRequest, res) => {
  const days = parseInt(req.query.days as string) || 30;

  const expiryDate = new Date();
  expiryDate.setDate(expiryDate.getDate() + days);

  const documents = await prisma.document.findMany({
    where: {
      tenantId: req.user!.tenantId,
      status: 'ACTIVE',
      expiryDate: {
        lte: expiryDate,
        gte: new Date(),
      },
    },
    include: {
      employee: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
    orderBy: { expiryDate: 'asc' },
  });

  res.json(documents);
});

/**
 * @swagger
 * /documents/stats:
 *   get:
 *     tags: [Documents]
 *     summary: Get document statistics
 *     security:
 *       - bearerAuth: []
 */
router.get('/reports/stats', requirePermissions('documents:read'), async (req: AuthRequest, res) => {
  const totalDocuments = await prisma.document.count({
    where: {
      tenantId: req.user!.tenantId,
      status: 'ACTIVE',
    },
  });

  const byCategory = await prisma.document.groupBy({
    by: ['category'],
    where: {
      tenantId: req.user!.tenantId,
      status: 'ACTIVE',
    },
    _count: true,
  });

  const totalSize = await prisma.document.aggregate({
    where: {
      tenantId: req.user!.tenantId,
      status: 'ACTIVE',
    },
    _sum: {
      fileSize: true,
    },
  });

  const recentUploads = await prisma.document.count({
    where: {
      tenantId: req.user!.tenantId,
      status: 'ACTIVE',
      createdAt: {
        gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      },
    },
  });

  res.json({
    totalDocuments,
    byCategory,
    totalStorageUsed: totalSize._sum.fileSize,
    recentUploads,
  });
});

export default router;
