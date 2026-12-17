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
import fs from 'fs';
import { syncEmployees, IncomingEmployee } from '../services/employee-sync';

const router: IRouter = Router();

router.use(authenticate);

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.resolve(config.uploadDir);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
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

// Column names people actually use in HR exports, mapped to CRMX's fields. Matching ignores case,
// spaces, dots and underscores, so "Employee ID", "employee_id" and "EmployeeID" are the same.
const COLUMN_SYNONYMS: Record<string, string[]> = {
  employeeNumber: ['employeenumber', 'employeeno', 'employeeid', 'empid', 'empno', 'staffid', 'personnelnumber', 'personid', 'pernr', 'employeecode', 'empcode'],
  firstName: ['firstname', 'givenname', 'fname', 'forename'],
  lastName: ['lastname', 'surname', 'familyname', 'lname'],
  fullName: ['name', 'fullname', 'employeename'],
  email: ['email', 'workemail', 'officialemail', 'officeemail', 'emailaddress', 'emailid', 'companyemail', 'mail'],
  phone: ['phone', 'mobile', 'mobilenumber', 'phonenumber', 'contactnumber', 'cell'],
  dateOfBirth: ['dateofbirth', 'dob', 'birthdate'],
  hireDate: ['hiredate', 'dateofjoining', 'doj', 'joiningdate', 'startdate', 'joindate'],
  departmentCode: ['departmentcode', 'deptcode', 'costcenter', 'costcentre'],
  departmentName: ['department', 'departmentname', 'dept', 'deptname', 'division', 'team'],
  jobTitle: ['jobtitle', 'title', 'designation', 'position', 'role'],
  managerRef: ['manager', 'managerid', 'manageremployeenumber', 'manageremail', 'reportingmanager', 'reportsto', 'supervisor', 'linemanager', 'managercode'],
  employmentType: ['employmenttype', 'employeetype', 'contracttype', 'emptype', 'workertype'],
  status: ['status', 'employmentstatus', 'employeestatus'],
  gender: ['gender', 'sex'],
  city: ['city', 'location', 'worklocation', 'office', 'base'],
  country: ['country'],
};
const squash = (s: string) => String(s).toLowerCase().replace(/[\s._\-/()]+/g, '');

function suggestMappings(entity: string, columns: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const taken = new Set<string>();
  const fields = entity === 'employees'
    ? Object.keys(COLUMN_SYNONYMS)
    : [...(entityTemplates[entity]?.requiredFields || []), ...(entityTemplates[entity]?.optionalFields || [])];
  for (const field of fields) {
    const names = [squash(field), ...(entity === 'employees' ? COLUMN_SYNONYMS[field] : [])];
    const col = columns.find((c) => !taken.has(c) && names.includes(squash(c)));
    if (col) { out[field] = col; taken.add(col); }
  }
  return out;
}

function readRows(filePath: string): Record<string, any>[] {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.csv') {
    return csvParse(fs.readFileSync(filePath, 'utf-8'), { columns: true, skip_empty_lines: true, trim: true, bom: true });
  }
  const workbook = XLSX.readFile(filePath, { cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { defval: '' });
}

/** Where an import job's file lives. Only the server decides this; a client never sends a path. */
function jobFilePath(job: { fileUrl: string }) {
  return path.join(path.resolve(config.uploadDir), path.basename(job.fileUrl));
}

function mapRow(row: Record<string, any>, mappings: Record<string, string>) {
  const mapped: Record<string, any> = {};
  for (const [field, column] of Object.entries(mappings)) {
    if (column && row[column] !== undefined && row[column] !== '') mapped[field] = row[column];
  }
  if ((!mapped.firstName || !mapped.lastName) && mapped.fullName) {
    const parts = String(mapped.fullName).trim().split(/\s+/);
    mapped.firstName = mapped.firstName || parts[0];
    mapped.lastName = mapped.lastName || parts.slice(1).join(' ') || parts[0];
  }
  return mapped;
}

function toIncoming(m: Record<string, any>, rowNumber: number): IncomingEmployee {
  return {
    employeeNumber: m.employeeNumber !== undefined ? String(m.employeeNumber) : undefined,
    firstName: m.firstName, lastName: m.lastName, email: m.email, phone: m.phone !== undefined ? String(m.phone) : undefined,
    dateOfBirth: parseDate(m.dateOfBirth), hireDate: parseDate(m.hireDate),
    departmentCode: m.departmentCode, departmentName: m.departmentName, jobTitle: m.jobTitle,
    managerRef: m.managerRef !== undefined ? String(m.managerRef) : undefined,
    employmentType: m.employmentType, status: m.status, gender: m.gender, city: m.city, country: m.country,
    label: `row ${rowNumber}`,
  };
}

/**
 * @swagger
 * /import/preview:
 *   post:
 *     tags: [Import]
 *     summary: Upload a file, check it, and get an import job to run
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/preview',
  requirePermissions('import:manage'),
  upload.single('file'),
  async (req: AuthRequest, res) => {
    if (!req.file) throw new BadRequestError('File is required');
    const entity = req.body.entity || 'employees';
    const template = entityTemplates[entity];
    if (!template) {
      fs.rmSync(req.file.path, { force: true });
      throw new BadRequestError(`Import not supported for entity: ${entity}`);
    }

    let rows: Record<string, any>[];
    try {
      rows = readRows(req.file.path);
    } catch (error: any) {
      fs.rmSync(req.file.path, { force: true });
      throw new BadRequestError(`Couldn't read the file: ${error.message}`);
    }
    if (!rows.length) {
      fs.rmSync(req.file.path, { force: true });
      throw new BadRequestError('The file has no rows under the header');
    }

    const columns = Object.keys(rows[0]);
    const mappings = suggestMappings(entity, columns);
    const required = entity === 'employees' ? ['email'] : template.requiredFields;
    const unmapped = required.filter((f) => !mappings[f]);
    if (entity === 'employees' && !mappings.firstName && !mappings.fullName) unmapped.push('firstName');
    if (entity === 'employees' && !mappings.lastName && !mappings.fullName) unmapped.push('lastName');

    const validatedRows = rows.slice(0, 100).map((row, index) => {
      const m = entity === 'employees' ? mapRow(row, mappings) : mapRow(row, mappings);
      const errors: string[] = [];
      const warnings: string[] = [];
      const need = entity === 'employees' ? ['firstName', 'lastName', 'email'] : template.requiredFields;
      for (const f of need) if (!m[f] || String(m[f]).trim() === '') errors.push(`Missing ${f}`);
      if (m.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(m.email).trim())) errors.push('Invalid email format');
      for (const f of ['dateOfBirth', 'hireDate', 'startDate', 'endDate', 'purchaseDate', 'warrantyExpiry', 'date']) {
        if (m[f] && !parseDate(m[f])) warnings.push(`Couldn't read the date in ${f}`);
      }
      return { rowNumber: index + 2, data: m, isValid: errors.length === 0, errors, warnings };
    });

    const job = await db.ImportJob.create({
      tenantId: req.user!.tenantId,
      userId: req.user!.id,
      type: entity,
      fileName: req.file.originalname,
      fileUrl: path.basename(req.file.path),
      status: 'PENDING',
      totalRows: rows.length,
    });

    res.json({
      importJobId: job._id,
      fileName: req.file.originalname,
      entity,
      summary: {
        totalRows: rows.length,
        previewedRows: validatedRows.length,
        validRows: validatedRows.filter((r) => r.isValid).length,
        invalidRows: validatedRows.filter((r) => !r.isValid).length,
      },
      columns,
      suggestedMappings: mappings,
      unmappedRequired: unmapped,
      preview: validatedRows,
    });
  },
);

/**
 * @swagger
 * /import/execute:
 *   post:
 *     tags: [Import]
 *     summary: Run an import job made by /import/preview
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/execute',
  requirePermissions('import:manage'),
  validate([
    body('importJobId').isMongoId(),
    body('columnMappings').optional().isObject(),
    body('options').optional().isObject(),
  ]),
  async (req: AuthRequest, res) => {
    const { importJobId, options = {} } = req.body;
    const job = await db.ImportJob.findOne({ _id: importJobId, tenantId: req.user!.tenantId });
    if (!job) throw new NotFoundError('Import job not found');
    if (job.status !== 'PENDING') throw new BadRequestError(`This import has already run (${job.status.toLowerCase()})`);
    const file = jobFilePath(job);
    if (!fs.existsSync(file)) throw new BadRequestError('The uploaded file is gone; upload it again');

    const rows = readRows(file);
    const mappings: Record<string, string> = req.body.columnMappings || suggestMappings(job.type, Object.keys(rows[0] || {}));
    const tenantId = String(req.user!.tenantId);

    if (job.type === 'employees') {
      // Employees run in the request so a plan-limit refusal comes straight back and nothing is half-done.
      const claimed = await db.ImportJob.findOneAndUpdate({ _id: job._id, status: 'PENDING' }, { status: 'PROCESSING', startedAt: new Date() });
      if (!claimed) throw new BadRequestError('This import is already running');
      try {
        const incoming = rows.map((r, i) => toIncoming(mapRow(r, mappings), i + 2));
        const result = await syncEmployees(tenantId, incoming, { source: path.extname(job.fileName).toLowerCase() === '.csv' ? 'CSV' : 'EXCEL', updateExisting: options.updateExisting !== false });
        const done = result.created + result.updated + result.unchanged;
        await db.ImportJob.updateOne({ _id: job._id }, {
          status: result.failed === 0 ? 'COMPLETED' : done === 0 ? 'FAILED' : 'PARTIAL',
          completedAt: new Date(), totalRows: rows.length, processedRows: rows.length,
          successRows: done, failedRows: result.failed, importErrors: result.errors.slice(0, 500),
        });
        await db.AuditLog.create({ tenantId, userId: req.user!.id, action: 'IMPORT', entityType: 'employee', entityId: String(job._id), newValues: { file: job.fileName, created: result.created, updated: result.updated, failed: result.failed } });
        fs.rmSync(file, { force: true });
        return res.json({ importJobId: job._id, status: result.failed === 0 ? 'COMPLETED' : done === 0 ? 'FAILED' : 'PARTIAL', ...result });
      } catch (e: any) {
        await db.ImportJob.updateOne({ _id: job._id }, { status: 'FAILED', completedAt: new Date(), importErrors: [{ row: 0, error: e.message }] });
        throw e;
      }
    }

    await db.ImportJob.updateOne({ _id: job._id }, { status: 'PROCESSING', startedAt: new Date() });
    processImportAsync(String(job._id), file, rows, job.type, mappings, options, tenantId);
    res.json({ message: 'Import started', importJobId: job._id });
  },
);

// Background processor for the other record types (departments, attendance, leaves, assets).
async function processImportAsync(
  jobId: string,
  filePath: string,
  rows: Record<string, any>[],
  entity: string,
  columnMappings: Record<string, string>,
  options: { skipDuplicates?: boolean; updateExisting?: boolean } = {},
  tenantId: string,
) {
  const totalRows = rows.length;
  let successRows = 0;
  let failedRows = 0;
  const errorDetails: Array<{ row: number; error: string }> = [];

  try {
    for (let i = 0; i < rows.length; i++) {
      const rowNumber = i + 2;
      try {
        const mappedData = mapRow(rows[i], columnMappings);
        switch (entity) {
          case 'departments': await importDepartment(mappedData, tenantId, options); break;
          case 'attendance': await importAttendance(mappedData, tenantId); break;
          case 'leaves': await importLeave(mappedData, tenantId); break;
          case 'assets': await importAsset(mappedData, tenantId, options); break;
          default: throw new Error(`Unknown import type ${entity}`);
        }
        successRows++;
      } catch (error: any) {
        failedRows++;
        errorDetails.push({ row: rowNumber, error: error.message });
      }
      if (i % 100 === 0) {
        await db.ImportJob.findByIdAndUpdate(jobId, { totalRows, processedRows: i + 1, successRows, failedRows });
      }
    }
    await db.ImportJob.findByIdAndUpdate(jobId, {
      status: failedRows === 0 ? 'COMPLETED' : failedRows === totalRows ? 'FAILED' : 'PARTIAL',
      completedAt: new Date(), totalRows, processedRows: totalRows, successRows, failedRows,
      importErrors: errorDetails.slice(0, 500),
    });
  } catch (error: any) {
    logger.error('Import job failed', { jobId, error: error.message });
    await db.ImportJob.findByIdAndUpdate(jobId, { status: 'FAILED', completedAt: new Date(), totalRows, successRows, failedRows, importErrors: [{ row: 0, error: error.message }] });
  } finally {
    fs.rmSync(filePath, { force: true });
  }
}

// Entity import functions (employees go through services/employee-sync)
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
const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/**
 * Reads the dates HR files carry: 2024-03-15, 15/03/2024 and 15-03-2024 (day first, as in India),
 * 15-Mar-2024, Excel's own date cells and Excel day numbers. Returns midnight UTC of that day.
 */
function parseDate(value: any): Date | null {
  if (value === undefined || value === null || value === '') return null;
  const utc = (y: number, m: number, d: number) => {
    const dt = new Date(Date.UTC(y, m, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m && dt.getUTCDate() === d ? dt : null;
  };
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    // Excel date cells come back as local midnight, sometimes a few seconds off; round to the nearest day.
    const t = new Date(value.getTime() + 12 * 3600 * 1000 - value.getTimezoneOffset() * 60000);
    return utc(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
  }
  if (typeof value === 'number' && value > 59 && value < 80000) {
    // An Excel day number: days since 1899-12-30.
    return new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
  }
  const str = String(value).trim();
  let m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (m) return utc(+m[1], +m[2] - 1, +m[3]);
  m = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return utc(+m[3], +m[2] - 1, +m[1]);
  m = str.match(/^(\d{1,2})[\s/-]([A-Za-z]{3})[A-Za-z]*[\s/-](\d{2,4})$/);
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return utc(y, MONTHS[m[2].toLowerCase()], +m[1]);
  }
  m = str.match(/^\/Date\((-?\d+)(?:[+-]\d+)?\)\/$/); // SAP OData v2
  if (m) return new Date(+m[1]);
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
