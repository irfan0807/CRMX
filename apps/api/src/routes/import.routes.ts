import { Router, type IRouter } from 'express';
import { body, query } from 'express-validator';
import multer from 'multer';
import path from 'path';
import * as XLSX from 'xlsx';
import { parse as csvParse } from 'csv-parse/sync';
import { v4 as uuidv4 } from 'uuid';
import { db, paginate } from '../config/database';
import { validate } from '../middleware/validate';
import { authenticate, requirePermissions, AuthRequest } from '../middleware/auth';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';
import { config } from '../config';

const router: IRouter = Router();

router.use(authenticate);

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `import_${uuidv4()}${path.extname(file.originalname)}`;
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
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
      'application/csv',
    ];
    const allowedExtensions = ['.xlsx', '.xls', '.csv'];
    const ext = path.extname(file.originalname).toLowerCase();

    if (allowedTypes.includes(file.mimetype) || allowedExtensions.includes(ext)) {
      cb(null, true);
    } else {
      cb(new BadRequestError('Only Excel (.xlsx, .xls) and CSV files are allowed') as any);
    }
  },
});

// Entity templates for import
const entityTemplates: Record<string, { requiredFields: string[]; optionalFields: string[] }> = {
  employees: {
    requiredFields: ['firstName', 'lastName', 'email'],
    optionalFields: [
      'employeeNumber',
      'phone',
      'dateOfBirth',
      'hireDate',
      'departmentCode',
      'designationCode',
      'managerId',
      'gender',
      'maritalStatus',
      'nationality',
      'address',
      'city',
      'state',
      'country',
      'postalCode',
      'emergencyContactName',
      'emergencyContactPhone',
      'basicSalary',
    ],
  },
  departments: {
    requiredFields: ['name', 'code'],
    optionalFields: ['description', 'parentCode', 'headEmployeeId', 'costCenter', 'location'],
  },
  attendance: {
    requiredFields: ['employeeId', 'date', 'status'],
    optionalFields: ['checkIn', 'checkOut', 'workHours', 'overtimeHours', 'notes'],
  },
  leaves: {
    requiredFields: ['employeeId', 'leaveTypeCode', 'startDate', 'endDate'],
    optionalFields: ['reason', 'isHalfDay', 'halfDayType'],
  },
  assets: {
    requiredFields: ['name', 'assetTag', 'categoryCode'],
    optionalFields: [
      'serialNumber',
      'manufacturer',
      'model',
      'purchaseDate',
      'purchasePrice',
      'warrantyExpiry',
      'assignedToEmployeeId',
    ],
  },
};

/**
 * @swagger
 * /import/templates/{entity}:
 *   get:
 *     tags: [Import]
 *     summary: Download import template
 *     security:
 *       - bearerAuth: []
 */
router.get('/templates/:entity', requirePermissions('import:manage'), async (req: AuthRequest, res) => {
  const { entity } = req.params;
  const template = entityTemplates[entity];

  if (!template) {
    throw new BadRequestError(`Template not available for entity: ${entity}`);
  }

  // Create workbook with headers
  const wb = XLSX.utils.book_new();
  const headers = [...template.requiredFields, ...template.optionalFields];
  const ws = XLSX.utils.aoa_to_sheet([headers]);

  // Add sample data row
  const sampleData = headers.map((h) => `sample_${h}`);
  XLSX.utils.sheet_add_aoa(ws, [sampleData], { origin: 'A2' });

  // Add validation notes
  const notes = template.requiredFields.map((f) => `${f} (required)`);
  notes.push(...template.optionalFields.map((f) => `${f} (optional)`));

  XLSX.utils.book_append_sheet(wb, ws, entity);

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Disposition', `attachment; filename="${entity}_template.xlsx"`);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buffer);
});

/**
 * @swagger
 * /import/preview:
 *   post:
 *     tags: [Import]
 *     summary: Preview import file
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/preview',
  requirePermissions('import:manage'),
  upload.single('file'),
  async (req: AuthRequest, res) => {
    if (!req.file) {
      throw new BadRequestError('File is required');
    }

    const { entity } = req.body;
    const template = entityTemplates[entity];

    if (!template) {
      throw new BadRequestError(`Import not supported for entity: ${entity}`);
    }

    let rows: Record<string, any>[] = [];
    const ext = path.extname(req.file.originalname).toLowerCase();

    try {
      if (ext === '.csv') {
        const fileContent = require('fs').readFileSync(req.file.path, 'utf-8');
        rows = csvParse(fileContent, {
          columns: true,
          skip_empty_lines: true,
          trim: true,
        });
      } else {
        const workbook = XLSX.readFile(req.file.path);
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        rows = XLSX.utils.sheet_to_json(sheet);
      }
    } catch (error: any) {
      throw new BadRequestError(`Failed to parse file: ${error.message}`);
    }

    // Validate rows
    const validatedRows = rows.map((row, index) => {
      const errors: string[] = [];
      const warnings: string[] = [];

      // Check required fields
      for (const field of template.requiredFields) {
        if (!row[field] || row[field].toString().trim() === '') {
          errors.push(`Missing required field: ${field}`);
        }
      }

      // Validate email format
      if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) {
        errors.push('Invalid email format');
      }

      // Validate date formats
      const dateFields = ['dateOfBirth', 'hireDate', 'startDate', 'endDate', 'purchaseDate', 'warrantyExpiry', 'date'];
      for (const field of dateFields) {
        if (row[field]) {
          const dateValue = parseDate(row[field]);
          if (!dateValue) {
            warnings.push(`Invalid date format for ${field}, expected YYYY-MM-DD`);
          }
        }
      }

      return {
        rowNumber: index + 2, // Account for header row
        data: row,
        isValid: errors.length === 0,
        errors,
        warnings,
      };
    });

    const summary = {
      totalRows: validatedRows.length,
      validRows: validatedRows.filter((r) => r.isValid).length,
      invalidRows: validatedRows.filter((r) => !r.isValid).length,
      rowsWithWarnings: validatedRows.filter((r) => r.warnings.length > 0).length,
    };

    // Return preview (first 100 rows)
    res.json({
      fileName: req.file.originalname,
      filePath: req.file.path,
      entity,
      summary,
      preview: validatedRows.slice(0, 100),
      columns: Object.keys(rows[0] || {}),
      expectedColumns: [...template.requiredFields, ...template.optionalFields],
    });
  },
);

/**
 * @swagger
 * /import/execute:
 *   post:
 *     tags: [Import]
 *     summary: Execute import
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/execute',
  requirePermissions('import:manage'),
  validate([
    body('filePath').notEmpty(),
    body('entity').isIn(['employees', 'departments', 'attendance', 'leaves', 'assets']),
    body('columnMappings').isObject(),
  ]),
  async (req: AuthRequest, res) => {
    const { filePath, entity, columnMappings, options } = req.body;

    // Create import job
    const importJob = await db.ImportJob.create({
      tenantId: req.user!.tenantId,
      entityType: entity,
      fileName: path.basename(filePath),
      filePath,
      columnMappings,
      status: 'PROCESSING',
      startedAt: new Date(),
      processedBy: req.user!.id,
    });

    // Process import asynchronously
    processImportAsync(importJob._id.toString(), filePath, entity, columnMappings, options, req.user!.tenantId);

    res.json({
      message: 'Import started',
      importJobId: importJob._id,
    });
  },
);

// Async import processor
async function processImportAsync(
  jobId: string,
  filePath: string,
  entity: string,
  columnMappings: Record<string, string>,
  options: { skipDuplicates?: boolean; updateExisting?: boolean } = {},
  tenantId: string,
) {
  let rows: Record<string, any>[] = [];
  let totalRows = 0;
  let successCount = 0;
  let failedCount = 0;
  const errorDetails: Array<{ row: number; error: string }> = [];

  try {
    const ext = path.extname(filePath).toLowerCase();

    if (ext === '.csv') {
      const fileContent = require('fs').readFileSync(filePath, 'utf-8');
      rows = csvParse(fileContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      });
    } else {
      const workbook = XLSX.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      rows = XLSX.utils.sheet_to_json(sheet);
    }

    totalRows = rows.length;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNumber = i + 2;

      try {
        // Map columns
        const mappedData: Record<string, any> = {};
        for (const [targetField, sourceColumn] of Object.entries(columnMappings)) {
          if (row[sourceColumn] !== undefined) {
            mappedData[targetField] = row[sourceColumn];
          }
        }

        switch (entity) {
          case 'employees':
            await importEmployee(mappedData, tenantId, options);
            break;
          case 'departments':
            await importDepartment(mappedData, tenantId, options);
            break;
          case 'attendance':
            await importAttendance(mappedData, tenantId);
            break;
          case 'leaves':
            await importLeave(mappedData, tenantId);
            break;
          case 'assets':
            await importAsset(mappedData, tenantId, options);
            break;
        }

        successCount++;
      } catch (error: any) {
        failedCount++;
        errorDetails.push({ row: rowNumber, error: error.message });
        logger.error('Import row failed', { jobId, rowNumber, error: error.message });
      }

      // Update progress every 100 rows
      if (i % 100 === 0) {
        await db.ImportJob.findByIdAndUpdate(jobId, {
          totalRows,
          successCount,
          failedCount,
        });
      }
    }

    // Finalize import job
    await db.ImportJob.findByIdAndUpdate(jobId, {
      status: failedCount === 0 ? 'COMPLETED' : failedCount === totalRows ? 'FAILED' : 'PARTIAL',
      completedAt: new Date(),
      totalRows,
      successCount,
      failedCount,
      importErrors: errorDetails.length > 0 ? errorDetails : undefined,
    });
  } catch (error: any) {
    logger.error('Import job failed', { jobId, error: error.message });

    await db.ImportJob.findByIdAndUpdate(jobId, {
      status: 'FAILED',
      completedAt: new Date(),
      totalRows,
      successCount,
      failedCount,
      importErrors: [{ row: 0, error: error.message }],
    });
  }
}

// Entity import functions
async function importEmployee(
  data: Record<string, any>,
  tenantId: string,
  options: { skipDuplicates?: boolean; updateExisting?: boolean },
) {
  const orConditions: any[] = [];
  if (data.email) orConditions.push({ email: data.email });
  if (data.employeeNumber) orConditions.push({ employeeNumber: data.employeeNumber });

  const existing = orConditions.length > 0
    ? await db.Employee.findOne({
        tenantId,
        $or: orConditions,
      })
    : null;

  if (existing) {
    if (options.skipDuplicates) {
      return;
    }
    if (options.updateExisting) {
      await db.Employee.findByIdAndUpdate(existing._id, {
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        dateOfBirth: parseDate(data.dateOfBirth),
        gender: data.gender,
        maritalStatus: data.maritalStatus,
        nationality: data.nationality,
        address: data.address,
        city: data.city,
        state: data.state,
        country: data.country,
        postalCode: data.postalCode,
        emergencyContact: data.emergencyContactName
          ? {
              name: data.emergencyContactName,
              phone: data.emergencyContactPhone,
            }
          : undefined,
      });
      return;
    }
    throw new Error('Duplicate employee found');
  }

  // Find department by code
  let departmentId: string | null = null;
  if (data.departmentCode) {
    const dept = await db.Department.findOne({
      code: data.departmentCode,
      tenantId,
    });
    departmentId = dept?._id?.toString() || null;
  }

  // Find designation by code
  let designationId: string | null = null;
  if (data.designationCode) {
    const desig = await db.Designation.findOne({
      code: data.designationCode,
      tenantId,
    });
    designationId = desig?._id?.toString() || null;
  }

  await db.Employee.create({
    tenantId,
    firstName: data.firstName,
    lastName: data.lastName,
    email: data.email,
    employeeNumber: data.employeeNumber || generateEmployeeNumber(),
    phone: data.phone,
    dateOfBirth: parseDate(data.dateOfBirth),
    hireDate: parseDate(data.hireDate) || new Date(),
    departmentId,
    designationId,
    gender: data.gender,
    maritalStatus: data.maritalStatus,
    nationality: data.nationality,
    address: data.address,
    city: data.city,
    state: data.state,
    country: data.country,
    postalCode: data.postalCode,
    emergencyContact: data.emergencyContactName
      ? {
          name: data.emergencyContactName,
          phone: data.emergencyContactPhone,
        }
      : undefined,
    status: 'ACTIVE',
  });
}

async function importDepartment(
  data: Record<string, any>,
  tenantId: string,
  options: { skipDuplicates?: boolean; updateExisting?: boolean },
) {
  const existing = await db.Department.findOne({
    code: data.code,
    tenantId,
  });

  if (existing) {
    if (options.skipDuplicates) return;
    if (options.updateExisting) {
      await db.Department.findByIdAndUpdate(existing._id, {
        name: data.name,
        description: data.description,
        costCenter: data.costCenter,
      });
      return;
    }
    throw new Error('Duplicate department found');
  }

  let parentId: string | null = null;
  if (data.parentCode) {
    const parent = await db.Department.findOne({
      code: data.parentCode,
      tenantId,
    });
    parentId = parent?._id?.toString() || null;
  }

  await db.Department.create({
    tenantId,
    name: data.name,
    code: data.code,
    description: data.description,
    parentId,
    costCenter: data.costCenter,
    isActive: true,
  });
}

async function importAttendance(data: Record<string, any>, tenantId: string) {
  const orConditions: any[] = [];
  if (data.employeeId) {
    orConditions.push(
      { _id: data.employeeId },
      { employeeNumber: data.employeeId },
      { email: data.employeeId }
    );
  }

  const employee = orConditions.length > 0
    ? await db.Employee.findOne({
        tenantId,
        $or: orConditions,
      })
    : null;

  if (!employee) {
    throw new Error(`Employee not found: ${data.employeeId}`);
  }

  const date = parseDate(data.date);
  if (!date) {
    throw new Error('Invalid date');
  }

  // Try to find existing attendance record
  const existingRecord = await db.AttendanceRecord.findOne({
    tenantId,
    employeeId: employee._id,
    date,
  });

  if (existingRecord) {
    await db.AttendanceRecord.findByIdAndUpdate(existingRecord._id, {
      status: data.status || 'PRESENT',
      checkIn: parseTime(data.checkIn),
      checkOut: parseTime(data.checkOut),
      workHours: data.workHours ? parseFloat(data.workHours) : null,
      overtimeHours: data.overtimeHours ? parseFloat(data.overtimeHours) : null,
      notes: data.notes,
    });
  } else {
    await db.AttendanceRecord.create({
      tenantId,
      employeeId: employee._id,
      date,
      status: data.status || 'PRESENT',
      checkIn: parseTime(data.checkIn),
      checkOut: parseTime(data.checkOut),
      workHours: data.workHours ? parseFloat(data.workHours) : null,
      overtimeHours: data.overtimeHours ? parseFloat(data.overtimeHours) : null,
      notes: data.notes,
    });
  }
}

async function importLeave(data: Record<string, any>, tenantId: string) {
  const orConditions: any[] = [];
  if (data.employeeId) {
    orConditions.push(
      { _id: data.employeeId },
      { employeeNumber: data.employeeId },
      { email: data.employeeId }
    );
  }

  const employee = orConditions.length > 0
    ? await db.Employee.findOne({
        tenantId,
        $or: orConditions,
      })
    : null;

  if (!employee) {
    throw new Error(`Employee not found: ${data.employeeId}`);
  }

  const leaveTypeOrConditions: any[] = [];
  if (data.leaveTypeCode) {
    leaveTypeOrConditions.push(
      { _id: data.leaveTypeCode },
      { code: data.leaveTypeCode }
    );
  }

  const leaveType = leaveTypeOrConditions.length > 0
    ? await db.LeaveType.findOne({
        tenantId,
        $or: leaveTypeOrConditions,
      })
    : null;

  if (!leaveType) {
    throw new Error(`Leave type not found: ${data.leaveTypeCode}`);
  }

  const startDate = parseDate(data.startDate);
  const endDate = parseDate(data.endDate);

  if (!startDate || !endDate) {
    throw new Error('Invalid start or end date');
  }

  const totalDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;

  await db.LeaveRequest.create({
    tenantId,
    employeeId: employee._id,
    leaveTypeId: leaveType._id,
    startDate,
    endDate,
    totalDays: data.isHalfDay ? 0.5 : totalDays,
    isHalfDay: data.isHalfDay === 'true' || data.isHalfDay === true,
    halfDayType: data.halfDayType,
    reason: data.reason,
    status: 'APPROVED', // Auto-approve imported leaves
  });
}

async function importAsset(
  data: Record<string, any>,
  tenantId: string,
  options: { skipDuplicates?: boolean; updateExisting?: boolean },
) {
  const existing = await db.Asset.findOne({
    assetTag: data.assetTag,
    tenantId,
  });

  if (existing) {
    if (options.skipDuplicates) return;
    if (options.updateExisting) {
      await db.Asset.findByIdAndUpdate(existing._id, {
        name: data.name,
        serialNumber: data.serialNumber,
        manufacturer: data.manufacturer,
        model: data.model,
      });
      return;
    }
    throw new Error('Duplicate asset found');
  }

  const categoryOrConditions: any[] = [];
  if (data.categoryCode) {
    categoryOrConditions.push(
      { _id: data.categoryCode },
      { code: data.categoryCode }
    );
  }

  const category = categoryOrConditions.length > 0
    ? await db.AssetCategory.findOne({
        tenantId,
        $or: categoryOrConditions,
      })
    : null;

  if (!category) {
    throw new Error(`Asset category not found: ${data.categoryCode}`);
  }

  await db.Asset.create({
    tenantId,
    name: data.name,
    assetTag: data.assetTag,
    categoryId: category._id,
    serialNumber: data.serialNumber,
    manufacturer: data.manufacturer,
    model: data.model,
    purchaseDate: parseDate(data.purchaseDate),
    purchasePrice: data.purchasePrice ? parseFloat(data.purchasePrice) : null,
    warrantyExpiry: parseDate(data.warrantyExpiry),
    status: 'AVAILABLE',
  });
}

// Helper functions
function parseDate(value: any): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  
  // Try different date formats
  const formats = [
    /^\d{4}-\d{2}-\d{2}$/, // YYYY-MM-DD
    /^\d{2}\/\d{2}\/\d{4}$/, // DD/MM/YYYY
    /^\d{2}-\d{2}-\d{4}$/, // DD-MM-YYYY
  ];

  const str = value.toString().trim();
  const date = new Date(str);
  
  if (!isNaN(date.getTime())) {
    return date;
  }
  
  return null;
}

function parseTime(value: any): Date | null {
  if (!value) return null;
  const str = value.toString().trim();
  
  // Handle time strings like "09:00" or "09:00:00"
  const match = str.match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (match) {
    const date = new Date();
    date.setHours(parseInt(match[1]), parseInt(match[2]), match[3] ? parseInt(match[3]) : 0, 0);
    return date;
  }
  
  return null;
}

function generateEmployeeNumber(): string {
  return `EMP${Date.now().toString(36).toUpperCase()}`;
}

/**
 * @swagger
 * /import/jobs:
 *   get:
 *     tags: [Import]
 *     summary: List import jobs
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/jobs',
  requirePermissions('import:read'),
  validate([
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ]),
  async (req: AuthRequest, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;

    const result = await paginate(
      db.ImportJob,
      { tenantId: req.user!.tenantId },
      page,
      limit,
      { sort: { createdAt: -1 } },
    );

    res.json(result);
  },
);

/**
 * @swagger
 * /import/jobs/{id}:
 *   get:
 *     tags: [Import]
 *     summary: Get import job by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/jobs/:id', requirePermissions('import:read'), async (req: AuthRequest, res) => {
  const job = await db.ImportJob.findOne({
    _id: req.params.id,
    tenantId: req.user!.tenantId,
  });

  if (!job) {
    throw new NotFoundError('Import job not found');
  }

  res.json(job);
});

export default router;
