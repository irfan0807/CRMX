/**
 * Import Service Types and Schemas
 */

import { z } from 'zod';

// ============================================================================
// IMPORT JOB TYPES
// ============================================================================

export type ImportStatus = 
  | 'PENDING'
  | 'VALIDATING'
  | 'VALIDATED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'ROLLED_BACK';

export type ImportEntityType =
  | 'EMPLOYEES'
  | 'ATTENDANCE'
  | 'SALARIES'
  | 'LEAVES'
  | 'DEPARTMENTS'
  | 'ASSETS'
  | 'PERFORMANCE'
  | 'CUSTOM';

export interface ImportJob {
  id: string;
  tenantId: string;
  userId: string;
  entityType: ImportEntityType;
  status: ImportStatus;
  
  // File info
  fileName: string;
  fileSize: number;
  fileType: 'xlsx' | 'xls' | 'csv';
  fileUrl: string;
  
  // Mapping configuration
  columnMappings: ColumnMapping[];
  sheetName?: string;
  headerRow: number;
  startRow: number;
  
  // Processing stats
  totalRows: number;
  processedRows: number;
  successRows: number;
  failedRows: number;
  skippedRows: number;
  
  // Validation results
  validationErrors: ValidationError[];
  validationWarnings: ValidationWarning[];
  
  // Processing errors
  processingErrors: ProcessingError[];
  
  // Timestamps
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  
  // Rollback support
  rollbackAvailable: boolean;
  rollbackData?: RollbackData;
  
  // Version tracking
  version: number;
  previousVersionId?: string;
}

export interface ColumnMapping {
  sourceColumn: string;
  sourceColumnIndex: number;
  targetField: string;
  targetFieldType: FieldType;
  transformation?: FieldTransformation;
  validation?: FieldValidation;
  required: boolean;
  defaultValue?: any;
}

export type FieldType = 
  | 'string'
  | 'number'
  | 'integer'
  | 'decimal'
  | 'date'
  | 'datetime'
  | 'boolean'
  | 'email'
  | 'phone'
  | 'currency'
  | 'percentage'
  | 'enum'
  | 'reference';

export interface FieldTransformation {
  type: 'uppercase' | 'lowercase' | 'trim' | 'format' | 'lookup' | 'custom';
  format?: string;
  lookupTable?: string;
  lookupField?: string;
  customFunction?: string;
}

export interface FieldValidation {
  type: 'required' | 'unique' | 'regex' | 'range' | 'enum' | 'reference' | 'custom';
  value?: any;
  message?: string;
}

export interface ValidationError {
  row: number;
  column: string;
  value: any;
  field: string;
  errorType: string;
  message: string;
}

export interface ValidationWarning {
  row: number;
  column: string;
  value: any;
  field: string;
  warningType: string;
  message: string;
}

export interface ProcessingError {
  row: number;
  errorCode: string;
  message: string;
  details?: any;
}

export interface RollbackData {
  createdIds: string[];
  updatedRecords: { id: string; previousData: any }[];
  deletedRecords: { id: string; data: any }[];
}

// ============================================================================
// IMPORT TEMPLATES
// ============================================================================

export interface ImportTemplate {
  id: string;
  name: string;
  entityType: ImportEntityType;
  description: string;
  
  // Column definitions
  columns: TemplateColumn[];
  
  // Sample data
  sampleData?: any[][];
  
  // Validation rules
  validationRules: TemplateValidationRule[];
  
  // Metadata
  version: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TemplateColumn {
  name: string;
  field: string;
  type: FieldType;
  required: boolean;
  description: string;
  example?: string;
  enumValues?: string[];
  format?: string;
  validation?: FieldValidation[];
}

export interface TemplateValidationRule {
  type: 'unique_combination' | 'conditional_required' | 'cross_field' | 'custom';
  fields: string[];
  condition?: string;
  message: string;
}

// ============================================================================
// PREVIEW DATA
// ============================================================================

export interface ImportPreview {
  jobId: string;
  fileName: string;
  
  // Sheet info
  sheets: string[];
  selectedSheet: string;
  
  // Data preview
  headers: string[];
  sampleRows: any[][];
  totalRows: number;
  
  // Auto-detected mappings
  suggestedMappings: ColumnMapping[];
  
  // Validation summary
  validationSummary: {
    totalErrors: number;
    totalWarnings: number;
    errorsByField: Record<string, number>;
    warningsByField: Record<string, number>;
  };
  
  // First N errors for preview
  previewErrors: ValidationError[];
  previewWarnings: ValidationWarning[];
}

// ============================================================================
// ZOD SCHEMAS FOR VALIDATION
// ============================================================================

export const EmployeeImportSchema = z.object({
  employeeId: z.string().min(1, 'Employee ID is required'),
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  email: z.string().email('Invalid email format'),
  phone: z.string().optional(),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  hireDate: z.coerce.date(),
  departmentCode: z.string().optional(),
  designationCode: z.string().optional(),
  reportingToId: z.string().optional(),
  salary: z.coerce.number().positive().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'TERMINATED']).default('ACTIVE'),
});

export const AttendanceImportSchema = z.object({
  employeeId: z.string().min(1, 'Employee ID is required'),
  date: z.coerce.date(),
  clockIn: z.string().optional(),
  clockOut: z.string().optional(),
  status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE']),
  workHours: z.coerce.number().min(0).max(24).optional(),
  overtimeHours: z.coerce.number().min(0).optional(),
  notes: z.string().optional(),
});

export const SalaryImportSchema = z.object({
  employeeId: z.string().min(1, 'Employee ID is required'),
  effectiveDate: z.coerce.date(),
  basicSalary: z.coerce.number().positive('Basic salary must be positive'),
  allowances: z.record(z.number()).optional(),
  deductions: z.record(z.number()).optional(),
  currency: z.string().default('USD'),
});

export const LeaveImportSchema = z.object({
  employeeId: z.string().min(1, 'Employee ID is required'),
  leaveType: z.string().min(1, 'Leave type is required'),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  days: z.coerce.number().positive(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).default('PENDING'),
  reason: z.string().optional(),
});

export type EmployeeImport = z.infer<typeof EmployeeImportSchema>;
export type AttendanceImport = z.infer<typeof AttendanceImportSchema>;
export type SalaryImport = z.infer<typeof SalaryImportSchema>;
export type LeaveImport = z.infer<typeof LeaveImportSchema>;

// ============================================================================
// DEFAULT TEMPLATES
// ============================================================================

export const EMPLOYEE_TEMPLATE: ImportTemplate = {
  id: 'employee-template-v1',
  name: 'Employee Import Template',
  entityType: 'EMPLOYEES',
  description: 'Template for importing employee master data',
  columns: [
    { name: 'Employee ID', field: 'employeeId', type: 'string', required: true, description: 'Unique employee identifier', example: 'EMP001' },
    { name: 'First Name', field: 'firstName', type: 'string', required: true, description: 'Employee first name', example: 'John' },
    { name: 'Last Name', field: 'lastName', type: 'string', required: true, description: 'Employee last name', example: 'Doe' },
    { name: 'Email', field: 'email', type: 'email', required: true, description: 'Work email address', example: 'john.doe@company.com' },
    { name: 'Phone', field: 'phone', type: 'phone', required: false, description: 'Contact phone number', example: '+1234567890' },
    { name: 'Date of Birth', field: 'dateOfBirth', type: 'date', required: false, description: 'Birth date (YYYY-MM-DD)', example: '1990-01-15' },
    { name: 'Gender', field: 'gender', type: 'enum', required: false, description: 'Gender', enumValues: ['MALE', 'FEMALE', 'OTHER'], example: 'MALE' },
    { name: 'Hire Date', field: 'hireDate', type: 'date', required: true, description: 'Employment start date', example: '2023-01-01' },
    { name: 'Department', field: 'departmentCode', type: 'string', required: false, description: 'Department code', example: 'ENGINEERING' },
    { name: 'Designation', field: 'designationCode', type: 'string', required: false, description: 'Job title/designation code', example: 'SOFTWARE_ENGINEER' },
    { name: 'Reports To', field: 'reportingToId', type: 'reference', required: false, description: 'Manager employee ID', example: 'EMP000' },
    { name: 'Monthly Salary', field: 'salary', type: 'currency', required: false, description: 'Monthly salary amount', example: '5000' },
    { name: 'Status', field: 'status', type: 'enum', required: false, description: 'Employment status', enumValues: ['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'TERMINATED'], example: 'ACTIVE' },
  ],
  validationRules: [
    { type: 'unique_combination', fields: ['employeeId'], message: 'Employee ID must be unique' },
    { type: 'unique_combination', fields: ['email'], message: 'Email must be unique' },
  ],
  version: '1.0.0',
  createdAt: new Date(),
  updatedAt: new Date(),
};

export const ATTENDANCE_TEMPLATE: ImportTemplate = {
  id: 'attendance-template-v1',
  name: 'Attendance Import Template',
  entityType: 'ATTENDANCE',
  description: 'Template for importing attendance records',
  columns: [
    { name: 'Employee ID', field: 'employeeId', type: 'string', required: true, description: 'Employee identifier', example: 'EMP001' },
    { name: 'Date', field: 'date', type: 'date', required: true, description: 'Attendance date (YYYY-MM-DD)', example: '2024-01-15' },
    { name: 'Clock In', field: 'clockIn', type: 'string', required: false, description: 'Clock in time (HH:MM)', example: '09:00' },
    { name: 'Clock Out', field: 'clockOut', type: 'string', required: false, description: 'Clock out time (HH:MM)', example: '18:00' },
    { name: 'Status', field: 'status', type: 'enum', required: true, description: 'Attendance status', enumValues: ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE'], example: 'PRESENT' },
    { name: 'Work Hours', field: 'workHours', type: 'decimal', required: false, description: 'Total work hours', example: '8.5' },
    { name: 'Overtime Hours', field: 'overtimeHours', type: 'decimal', required: false, description: 'Overtime hours', example: '1.5' },
    { name: 'Notes', field: 'notes', type: 'string', required: false, description: 'Additional notes', example: 'WFH' },
  ],
  validationRules: [
    { type: 'unique_combination', fields: ['employeeId', 'date'], message: 'Only one attendance record per employee per day' },
  ],
  version: '1.0.0',
  createdAt: new Date(),
  updatedAt: new Date(),
};

export const SALARY_TEMPLATE: ImportTemplate = {
  id: 'salary-template-v1',
  name: 'Salary Import Template',
  entityType: 'SALARIES',
  description: 'Template for importing salary records',
  columns: [
    { name: 'Employee ID', field: 'employeeId', type: 'string', required: true, description: 'Employee identifier', example: 'EMP001' },
    { name: 'Effective Date', field: 'effectiveDate', type: 'date', required: true, description: 'Salary effective date', example: '2024-01-01' },
    { name: 'Basic Salary', field: 'basicSalary', type: 'currency', required: true, description: 'Monthly basic salary', example: '5000' },
    { name: 'HRA', field: 'allowances.hra', type: 'currency', required: false, description: 'Housing allowance', example: '1000' },
    { name: 'Transport', field: 'allowances.transport', type: 'currency', required: false, description: 'Transport allowance', example: '500' },
    { name: 'Medical', field: 'allowances.medical', type: 'currency', required: false, description: 'Medical allowance', example: '300' },
    { name: 'Tax', field: 'deductions.tax', type: 'currency', required: false, description: 'Tax deduction', example: '800' },
    { name: 'Insurance', field: 'deductions.insurance', type: 'currency', required: false, description: 'Insurance deduction', example: '200' },
    { name: 'Currency', field: 'currency', type: 'string', required: false, description: 'Currency code', example: 'USD' },
  ],
  validationRules: [],
  version: '1.0.0',
  createdAt: new Date(),
  updatedAt: new Date(),
};
