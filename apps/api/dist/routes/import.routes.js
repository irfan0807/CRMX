"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const multer_1 = __importDefault(require("multer"));
const path_1 = __importDefault(require("path"));
const XLSX = __importStar(require("xlsx"));
const sync_1 = require("csv-parse/sync");
const uuid_1 = require("uuid");
const database_1 = require("../config/database");
const validate_1 = require("../middleware/validate");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const logger_1 = require("../utils/logger");
const config_1 = require("../config");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
// Configure multer for file uploads
const storage = multer_1.default.diskStorage({
    destination: (req, file, cb) => {
        cb(null, config_1.config.uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueName = `import_${(0, uuid_1.v4)()}${path_1.default.extname(file.originalname)}`;
        cb(null, uniqueName);
    },
});
const upload = (0, multer_1.default)({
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
        const ext = path_1.default.extname(file.originalname).toLowerCase();
        if (allowedTypes.includes(file.mimetype) || allowedExtensions.includes(ext)) {
            cb(null, true);
        }
        else {
            cb(new errorHandler_1.BadRequestError('Only Excel (.xlsx, .xls) and CSV files are allowed'));
        }
    },
});
// Entity templates for import
const entityTemplates = {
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
router.get('/templates/:entity', (0, auth_1.requirePermissions)('import:manage'), async (req, res) => {
    const { entity } = req.params;
    const template = entityTemplates[entity];
    if (!template) {
        throw new errorHandler_1.BadRequestError(`Template not available for entity: ${entity}`);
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
router.post('/preview', (0, auth_1.requirePermissions)('import:manage'), upload.single('file'), async (req, res) => {
    if (!req.file) {
        throw new errorHandler_1.BadRequestError('File is required');
    }
    const { entity } = req.body;
    const template = entityTemplates[entity];
    if (!template) {
        throw new errorHandler_1.BadRequestError(`Import not supported for entity: ${entity}`);
    }
    let rows = [];
    const ext = path_1.default.extname(req.file.originalname).toLowerCase();
    try {
        if (ext === '.csv') {
            const fileContent = require('fs').readFileSync(req.file.path, 'utf-8');
            rows = (0, sync_1.parse)(fileContent, {
                columns: true,
                skip_empty_lines: true,
                trim: true,
            });
        }
        else {
            const workbook = XLSX.readFile(req.file.path);
            const sheetName = workbook.SheetNames[0];
            const sheet = workbook.Sheets[sheetName];
            rows = XLSX.utils.sheet_to_json(sheet);
        }
    }
    catch (error) {
        throw new errorHandler_1.BadRequestError(`Failed to parse file: ${error.message}`);
    }
    // Validate rows
    const validatedRows = rows.map((row, index) => {
        const errors = [];
        const warnings = [];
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
});
/**
 * @swagger
 * /import/execute:
 *   post:
 *     tags: [Import]
 *     summary: Execute import
 *     security:
 *       - bearerAuth: []
 */
router.post('/execute', (0, auth_1.requirePermissions)('import:manage'), (0, validate_1.validate)([
    (0, express_validator_1.body)('filePath').notEmpty(),
    (0, express_validator_1.body)('entity').isIn(['employees', 'departments', 'attendance', 'leaves', 'assets']),
    (0, express_validator_1.body)('columnMappings').isObject(),
]), async (req, res) => {
    const { filePath, entity, columnMappings, options } = req.body;
    // Create import job
    const importJob = await database_1.prisma.importJob.create({
        data: {
            tenantId: req.user.tenantId,
            entityType: entity,
            fileName: path_1.default.basename(filePath),
            filePath,
            columnMappings,
            status: 'PROCESSING',
            startedAt: new Date(),
            processedBy: req.user.id,
        },
    });
    // Process import asynchronously
    processImportAsync(importJob.id, filePath, entity, columnMappings, options, req.user.tenantId);
    res.json({
        message: 'Import started',
        importJobId: importJob.id,
    });
});
// Async import processor
async function processImportAsync(jobId, filePath, entity, columnMappings, options = {}, tenantId) {
    let rows = [];
    let totalRows = 0;
    let successCount = 0;
    let failedCount = 0;
    const errorDetails = [];
    try {
        const ext = path_1.default.extname(filePath).toLowerCase();
        if (ext === '.csv') {
            const fileContent = require('fs').readFileSync(filePath, 'utf-8');
            rows = (0, sync_1.parse)(fileContent, {
                columns: true,
                skip_empty_lines: true,
                trim: true,
            });
        }
        else {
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
                const mappedData = {};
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
            }
            catch (error) {
                failedCount++;
                errorDetails.push({ row: rowNumber, error: error.message });
                logger_1.logger.error('Import row failed', { jobId, rowNumber, error: error.message });
            }
            // Update progress every 100 rows
            if (i % 100 === 0) {
                await database_1.prisma.importJob.update({
                    where: { id: jobId },
                    data: {
                        totalRows,
                        successCount,
                        failedCount,
                    },
                });
            }
        }
        // Finalize import job
        await database_1.prisma.importJob.update({
            where: { id: jobId },
            data: {
                status: failedCount === 0 ? 'COMPLETED' : failedCount === totalRows ? 'FAILED' : 'PARTIAL',
                completedAt: new Date(),
                totalRows,
                successCount,
                failedCount,
                errorDetails: errorDetails.length > 0 ? errorDetails : undefined,
            },
        });
    }
    catch (error) {
        logger_1.logger.error('Import job failed', { jobId, error: error.message });
        await database_1.prisma.importJob.update({
            where: { id: jobId },
            data: {
                status: 'FAILED',
                completedAt: new Date(),
                totalRows,
                successCount,
                failedCount,
                errorDetails: [{ row: 0, error: error.message }],
            },
        });
    }
}
// Entity import functions
async function importEmployee(data, tenantId, options) {
    const existing = await database_1.prisma.employee.findFirst({
        where: {
            tenantId,
            OR: [{ email: data.email }, { employeeNumber: data.employeeNumber }].filter(Boolean),
        },
    });
    if (existing) {
        if (options.skipDuplicates) {
            return;
        }
        if (options.updateExisting) {
            await database_1.prisma.employee.update({
                where: { id: existing.id },
                data: {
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
                },
            });
            return;
        }
        throw new Error('Duplicate employee found');
    }
    // Find department by code
    let departmentId = null;
    if (data.departmentCode) {
        const dept = await database_1.prisma.department.findFirst({
            where: { code: data.departmentCode, tenantId },
        });
        departmentId = dept?.id || null;
    }
    // Find designation by code
    let designationId = null;
    if (data.designationCode) {
        const desig = await database_1.prisma.designation.findFirst({
            where: { code: data.designationCode, tenantId },
        });
        designationId = desig?.id || null;
    }
    await database_1.prisma.employee.create({
        data: {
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
        },
    });
}
async function importDepartment(data, tenantId, options) {
    const existing = await database_1.prisma.department.findFirst({
        where: { code: data.code, tenantId },
    });
    if (existing) {
        if (options.skipDuplicates)
            return;
        if (options.updateExisting) {
            await database_1.prisma.department.update({
                where: { id: existing.id },
                data: {
                    name: data.name,
                    description: data.description,
                    costCenter: data.costCenter,
                },
            });
            return;
        }
        throw new Error('Duplicate department found');
    }
    let parentId = null;
    if (data.parentCode) {
        const parent = await database_1.prisma.department.findFirst({
            where: { code: data.parentCode, tenantId },
        });
        parentId = parent?.id || null;
    }
    await database_1.prisma.department.create({
        data: {
            tenantId,
            name: data.name,
            code: data.code,
            description: data.description,
            parentId,
            costCenter: data.costCenter,
            isActive: true,
        },
    });
}
async function importAttendance(data, tenantId) {
    const employee = await database_1.prisma.employee.findFirst({
        where: {
            tenantId,
            OR: [{ id: data.employeeId }, { employeeNumber: data.employeeId }, { email: data.employeeId }].filter(Boolean),
        },
    });
    if (!employee) {
        throw new Error(`Employee not found: ${data.employeeId}`);
    }
    const date = parseDate(data.date);
    if (!date) {
        throw new Error('Invalid date');
    }
    await database_1.prisma.attendanceRecord.upsert({
        where: {
            tenantId_employeeId_date: {
                tenantId,
                employeeId: employee.id,
                date,
            },
        },
        create: {
            tenantId,
            employeeId: employee.id,
            date,
            status: data.status || 'PRESENT',
            checkIn: parseTime(data.checkIn),
            checkOut: parseTime(data.checkOut),
            workHours: data.workHours ? parseFloat(data.workHours) : null,
            overtimeHours: data.overtimeHours ? parseFloat(data.overtimeHours) : null,
            notes: data.notes,
        },
        update: {
            status: data.status || 'PRESENT',
            checkIn: parseTime(data.checkIn),
            checkOut: parseTime(data.checkOut),
            workHours: data.workHours ? parseFloat(data.workHours) : null,
            overtimeHours: data.overtimeHours ? parseFloat(data.overtimeHours) : null,
            notes: data.notes,
        },
    });
}
async function importLeave(data, tenantId) {
    const employee = await database_1.prisma.employee.findFirst({
        where: {
            tenantId,
            OR: [{ id: data.employeeId }, { employeeNumber: data.employeeId }, { email: data.employeeId }].filter(Boolean),
        },
    });
    if (!employee) {
        throw new Error(`Employee not found: ${data.employeeId}`);
    }
    const leaveType = await database_1.prisma.leaveType.findFirst({
        where: {
            tenantId,
            OR: [{ id: data.leaveTypeCode }, { code: data.leaveTypeCode }].filter(Boolean),
        },
    });
    if (!leaveType) {
        throw new Error(`Leave type not found: ${data.leaveTypeCode}`);
    }
    const startDate = parseDate(data.startDate);
    const endDate = parseDate(data.endDate);
    if (!startDate || !endDate) {
        throw new Error('Invalid start or end date');
    }
    const totalDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    await database_1.prisma.leaveRequest.create({
        data: {
            tenantId,
            employeeId: employee.id,
            leaveTypeId: leaveType.id,
            startDate,
            endDate,
            totalDays: data.isHalfDay ? 0.5 : totalDays,
            isHalfDay: data.isHalfDay === 'true' || data.isHalfDay === true,
            halfDayType: data.halfDayType,
            reason: data.reason,
            status: 'APPROVED', // Auto-approve imported leaves
        },
    });
}
async function importAsset(data, tenantId, options) {
    const existing = await database_1.prisma.asset.findFirst({
        where: { assetTag: data.assetTag, tenantId },
    });
    if (existing) {
        if (options.skipDuplicates)
            return;
        if (options.updateExisting) {
            await database_1.prisma.asset.update({
                where: { id: existing.id },
                data: {
                    name: data.name,
                    serialNumber: data.serialNumber,
                    manufacturer: data.manufacturer,
                    model: data.model,
                },
            });
            return;
        }
        throw new Error('Duplicate asset found');
    }
    const category = await database_1.prisma.assetCategory.findFirst({
        where: {
            tenantId,
            OR: [{ id: data.categoryCode }, { code: data.categoryCode }].filter(Boolean),
        },
    });
    if (!category) {
        throw new Error(`Asset category not found: ${data.categoryCode}`);
    }
    await database_1.prisma.asset.create({
        data: {
            tenantId,
            name: data.name,
            assetTag: data.assetTag,
            categoryId: category.id,
            serialNumber: data.serialNumber,
            manufacturer: data.manufacturer,
            model: data.model,
            purchaseDate: parseDate(data.purchaseDate),
            purchasePrice: data.purchasePrice ? parseFloat(data.purchasePrice) : null,
            warrantyExpiry: parseDate(data.warrantyExpiry),
            status: 'AVAILABLE',
        },
    });
}
// Helper functions
function parseDate(value) {
    if (!value)
        return null;
    if (value instanceof Date)
        return value;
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
function parseTime(value) {
    if (!value)
        return null;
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
function generateEmployeeNumber() {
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
router.get('/jobs', (0, auth_1.requirePermissions)('import:read'), (0, validate_1.validate)([
    (0, express_validator_1.query)('page').optional().isInt({ min: 1 }),
    (0, express_validator_1.query)('limit').optional().isInt({ min: 1, max: 100 }),
]), async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const result = await (0, database_1.paginate)(database_1.prisma.importJob, {
        where: { tenantId: req.user.tenantId },
        orderBy: { createdAt: 'desc' },
    }, page, limit);
    res.json(result);
});
/**
 * @swagger
 * /import/jobs/{id}:
 *   get:
 *     tags: [Import]
 *     summary: Get import job by ID
 *     security:
 *       - bearerAuth: []
 */
router.get('/jobs/:id', (0, auth_1.requirePermissions)('import:read'), async (req, res) => {
    const job = await database_1.prisma.importJob.findFirst({
        where: {
            id: req.params.id,
            tenantId: req.user.tenantId,
        },
    });
    if (!job) {
        throw new errorHandler_1.NotFoundError('Import job not found');
    }
    res.json(job);
});
exports.default = router;
//# sourceMappingURL=import.routes.js.map