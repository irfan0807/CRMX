import { NextFunction, Response, Router } from 'express';
import { body, query } from 'express-validator';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { Types } from 'mongoose';
import { DocumentModel, Employee, AuditLog } from '@super-crm/database';
import { paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, hasPermission, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError, ForbiddenError } from '../middleware/errorHandler';
import { config } from '../config';
import { assertInCompany } from '../services/access-scope';
import { visibleDocuments, mayChangeDocument, forClient, discardUploads } from '../services/document-access';

const router: ReturnType<typeof Router> = Router();

router.use(authenticate);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.resolve(config.uploadDir);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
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

/** When an upload is refused after its file has arrived, the file isn't kept. */
const discardWhenRefused = (req: any, res: Response, next: NextFunction) => {
  res.on('finish', () => { if (res.statusCode >= 400) discardUploads(req); });
  next();
};

/** Files for someone else's record need documents write or manage, and that person must work here. */
async function assertMayFileFor(req: AuthRequest, employeeId: unknown) {
  if (!employeeId || String(employeeId) === String(req.user!.employeeId)) return;
  if (!hasPermission(req, 'documents:create')) throw new ForbiddenError('You can only add documents to your own record');
  await assertInCompany(Employee, req.user!.tenantId, employeeId, 'Employee');
}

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

    const where: Record<string, any> = {
      tenantId: req.user!.tenantId,
      status: 'ACTIVE',
    };

    if (category) where.category = category;
    if (employeeId) where.employeeId = employeeId;
    if (entityType) where.entityType = entityType;
    if (entityId) where.entityId = entityId;
    if (search) {
      const pattern = new RegExp(escapeRegex(search as string), 'i');
      where.$or = [{ name: pattern }, { description: pattern }];
    }

    where.$and = [visibleDocuments(req)];

    const result = await paginate(DocumentModel, where, page, limit, {
      sort: { createdAt: -1 },
      populate: [
        { path: 'employee', select: 'firstName lastName employeeNumber' },
        { path: 'uploadedBy', select: 'firstName lastName' },
      ],
    });

    res.json({ ...result, data: result.data.map(forClient) });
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

  const where: Record<string, any> = {
    tenantId: req.user!.tenantId,
    employeeId: req.user!.employeeId,
    status: 'ACTIVE',
  };

  if (category) where.category = category;

  const result = await paginate(DocumentModel, where, page, limit, { sort: { createdAt: -1 } });

  res.json({ ...result, data: result.data.map(forClient) });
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
// Download the stored file. The same people who may see the document may download it.
router.get('/:id/file', async (req: AuthRequest, res) => {
  const document = await DocumentModel.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
    status: 'ACTIVE',
    ...visibleDocuments(req),
  });
  if (!document) {
    throw new NotFoundError('Document not found');
  }

  const root = path.resolve(config.uploadDir);
  const filePath = path.resolve(document.filePath);
  if (!filePath.startsWith(root + path.sep)) {
    throw new NotFoundError('File not found');
  }

  res.download(filePath, document.fileName, (err) => {
    if (err && !res.headersSent) res.status(404).json({ message: 'File not found' });
  });
});

router.get('/:id', async (req: AuthRequest, res) => {
  const document = await DocumentModel.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
    status: 'ACTIVE',
    ...visibleDocuments(req),
  })
    .populate({ path: 'employee', select: 'firstName lastName' })
    .populate({ path: 'uploadedBy', select: 'firstName lastName' });

  if (!document) {
    throw new NotFoundError('Document not found');
  }

  res.json(forClient(document));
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
  discardWhenRefused,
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

    await assertMayFileFor(req, employeeId);

    let tagList: string[] = [];
    if (tags) {
      try { tagList = [].concat(Array.isArray(tags) ? tags : JSON.parse(tags)).map(String); } catch { tagList = String(tags).split(',').map((t) => t.trim()).filter(Boolean); }
    }

    const document = await DocumentModel.create({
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
      expiryDate: expiryDate ? new Date(expiryDate) : undefined,
      isConfidential: isConfidential === 'true',
      tags: tagList,
      uploadedById: req.user!.id,
      status: 'ACTIVE',
    });

    await AuditLog.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      action: 'CREATE',
      entityType: 'document',
      entityId: String(document._id),
      newValues: { name, category, fileName: req.file.originalname },
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    const created = await DocumentModel.findById(document._id).populate({ path: 'employee', select: 'firstName lastName' });

    res.status(201).json(forClient(created));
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
    const document = await DocumentModel.findOne({
      _id: req.params.id,
      tenantId: req.user!.tenantId,
      status: 'ACTIVE',
      ...visibleDocuments(req),
    });

    if (!document) {
      throw new NotFoundError('Document not found');
    }

    if (!mayChangeDocument(req, document, 'update')) {
      throw new ForbiddenError('Not authorized to update this document');
    }

    const { name, description, category, expiryDate, isConfidential, tags } = req.body;

    const updated = await DocumentModel.findByIdAndUpdate(
      req.params.id,
      {
        name,
        description,
        category,
        expiryDate: expiryDate ? new Date(expiryDate) : undefined,
        isConfidential,
        tags,
      },
      { new: true, runValidators: true },
    );

    res.json(forClient(updated));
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
  const document = await DocumentModel.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
    status: 'ACTIVE',
    ...visibleDocuments(req),
  });

  if (!document) {
    throw new NotFoundError('Document not found');
  }

  if (!mayChangeDocument(req, document, 'delete')) {
    throw new ForbiddenError('Not authorized to delete this document');
  }

  // Soft delete
  await DocumentModel.updateOne({ _id: req.params.id }, { status: 'DELETED', deletedAt: new Date() });

  await AuditLog.create({
    tenantId: req.user!.tenantId,
    userId: req.user!.id,
    action: 'DELETE',
    entityType: 'document',
    entityId: String(document._id),
    oldValues: { name: document.name, category: document.category },
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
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
  discardWhenRefused,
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
    await assertMayFileFor(req, employeeId);

    const documents = await Promise.all(
      files.map((file) =>
        DocumentModel.create({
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
        }),
      ),
    );

    res.status(201).json(documents.map(forClient));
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

  const documents = await DocumentModel.find({
    tenantId: req.user!.tenantId,
    status: 'ACTIVE',
    expiryDate: {
      $lte: expiryDate,
      $gte: new Date(),
    },
    ...visibleDocuments(req),
  })
    .populate({ path: 'employee', select: 'firstName lastName email' })
    .sort({ expiryDate: 1 });

  res.json(documents.map(forClient));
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
  const tenantId = new Types.ObjectId(req.user!.tenantId);
  const active: Record<string, any> = { tenantId, status: 'ACTIVE', ...visibleDocuments(req) };

  const totalDocuments = await DocumentModel.countDocuments(active);

  const byCategoryRows = await DocumentModel.aggregate([
    { $match: active },
    { $group: { _id: '$category', count: { $sum: 1 } } },
  ]);

  const [totalSize] = await DocumentModel.aggregate([
    { $match: active },
    { $group: { _id: null, fileSize: { $sum: '$fileSize' } } },
  ]);

  const recentUploads = await DocumentModel.countDocuments({
    ...active,
    createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
  });

  res.json({
    totalDocuments,
    byCategory: byCategoryRows.map((r) => ({ category: r._id, _count: r.count })),
    totalStorageUsed: totalSize?.fileSize ?? 0,
    recentUploads,
  });
});

export default router;
