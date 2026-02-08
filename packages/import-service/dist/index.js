var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  ATTENDANCE_TEMPLATE: () => ATTENDANCE_TEMPLATE,
  AttendanceImportSchema: () => AttendanceImportSchema,
  EMPLOYEE_TEMPLATE: () => EMPLOYEE_TEMPLATE,
  EmployeeImportSchema: () => EmployeeImportSchema,
  FileParser: () => FileParser,
  ImportProcessor: () => ImportProcessor,
  ImportService: () => ImportService,
  ImportValidator: () => ImportValidator,
  LeaveImportSchema: () => LeaveImportSchema,
  SALARY_TEMPLATE: () => SALARY_TEMPLATE,
  SalaryImportSchema: () => SalaryImportSchema,
  importService: () => importService
});
module.exports = __toCommonJS(index_exports);

// src/types.ts
var import_zod = require("zod");
var EmployeeImportSchema = import_zod.z.object({
  employeeId: import_zod.z.string().min(1, "Employee ID is required"),
  firstName: import_zod.z.string().min(1, "First name is required"),
  lastName: import_zod.z.string().min(1, "Last name is required"),
  email: import_zod.z.string().email("Invalid email format"),
  phone: import_zod.z.string().optional(),
  dateOfBirth: import_zod.z.coerce.date().optional(),
  gender: import_zod.z.enum(["MALE", "FEMALE", "OTHER"]).optional(),
  hireDate: import_zod.z.coerce.date(),
  departmentCode: import_zod.z.string().optional(),
  designationCode: import_zod.z.string().optional(),
  reportingToId: import_zod.z.string().optional(),
  salary: import_zod.z.coerce.number().positive().optional(),
  status: import_zod.z.enum(["ACTIVE", "INACTIVE", "ON_LEAVE", "TERMINATED"]).default("ACTIVE")
});
var AttendanceImportSchema = import_zod.z.object({
  employeeId: import_zod.z.string().min(1, "Employee ID is required"),
  date: import_zod.z.coerce.date(),
  clockIn: import_zod.z.string().optional(),
  clockOut: import_zod.z.string().optional(),
  status: import_zod.z.enum(["PRESENT", "ABSENT", "LATE", "HALF_DAY", "ON_LEAVE"]),
  workHours: import_zod.z.coerce.number().min(0).max(24).optional(),
  overtimeHours: import_zod.z.coerce.number().min(0).optional(),
  notes: import_zod.z.string().optional()
});
var SalaryImportSchema = import_zod.z.object({
  employeeId: import_zod.z.string().min(1, "Employee ID is required"),
  effectiveDate: import_zod.z.coerce.date(),
  basicSalary: import_zod.z.coerce.number().positive("Basic salary must be positive"),
  allowances: import_zod.z.record(import_zod.z.number()).optional(),
  deductions: import_zod.z.record(import_zod.z.number()).optional(),
  currency: import_zod.z.string().default("USD")
});
var LeaveImportSchema = import_zod.z.object({
  employeeId: import_zod.z.string().min(1, "Employee ID is required"),
  leaveType: import_zod.z.string().min(1, "Leave type is required"),
  startDate: import_zod.z.coerce.date(),
  endDate: import_zod.z.coerce.date(),
  days: import_zod.z.coerce.number().positive(),
  status: import_zod.z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).default("PENDING"),
  reason: import_zod.z.string().optional()
});
var EMPLOYEE_TEMPLATE = {
  id: "employee-template-v1",
  name: "Employee Import Template",
  entityType: "EMPLOYEES",
  description: "Template for importing employee master data",
  columns: [
    { name: "Employee ID", field: "employeeId", type: "string", required: true, description: "Unique employee identifier", example: "EMP001" },
    { name: "First Name", field: "firstName", type: "string", required: true, description: "Employee first name", example: "John" },
    { name: "Last Name", field: "lastName", type: "string", required: true, description: "Employee last name", example: "Doe" },
    { name: "Email", field: "email", type: "email", required: true, description: "Work email address", example: "john.doe@company.com" },
    { name: "Phone", field: "phone", type: "phone", required: false, description: "Contact phone number", example: "+1234567890" },
    { name: "Date of Birth", field: "dateOfBirth", type: "date", required: false, description: "Birth date (YYYY-MM-DD)", example: "1990-01-15" },
    { name: "Gender", field: "gender", type: "enum", required: false, description: "Gender", enumValues: ["MALE", "FEMALE", "OTHER"], example: "MALE" },
    { name: "Hire Date", field: "hireDate", type: "date", required: true, description: "Employment start date", example: "2023-01-01" },
    { name: "Department", field: "departmentCode", type: "string", required: false, description: "Department code", example: "ENGINEERING" },
    { name: "Designation", field: "designationCode", type: "string", required: false, description: "Job title/designation code", example: "SOFTWARE_ENGINEER" },
    { name: "Reports To", field: "reportingToId", type: "reference", required: false, description: "Manager employee ID", example: "EMP000" },
    { name: "Monthly Salary", field: "salary", type: "currency", required: false, description: "Monthly salary amount", example: "5000" },
    { name: "Status", field: "status", type: "enum", required: false, description: "Employment status", enumValues: ["ACTIVE", "INACTIVE", "ON_LEAVE", "TERMINATED"], example: "ACTIVE" }
  ],
  validationRules: [
    { type: "unique_combination", fields: ["employeeId"], message: "Employee ID must be unique" },
    { type: "unique_combination", fields: ["email"], message: "Email must be unique" }
  ],
  version: "1.0.0",
  createdAt: /* @__PURE__ */ new Date(),
  updatedAt: /* @__PURE__ */ new Date()
};
var ATTENDANCE_TEMPLATE = {
  id: "attendance-template-v1",
  name: "Attendance Import Template",
  entityType: "ATTENDANCE",
  description: "Template for importing attendance records",
  columns: [
    { name: "Employee ID", field: "employeeId", type: "string", required: true, description: "Employee identifier", example: "EMP001" },
    { name: "Date", field: "date", type: "date", required: true, description: "Attendance date (YYYY-MM-DD)", example: "2024-01-15" },
    { name: "Clock In", field: "clockIn", type: "string", required: false, description: "Clock in time (HH:MM)", example: "09:00" },
    { name: "Clock Out", field: "clockOut", type: "string", required: false, description: "Clock out time (HH:MM)", example: "18:00" },
    { name: "Status", field: "status", type: "enum", required: true, description: "Attendance status", enumValues: ["PRESENT", "ABSENT", "LATE", "HALF_DAY", "ON_LEAVE"], example: "PRESENT" },
    { name: "Work Hours", field: "workHours", type: "decimal", required: false, description: "Total work hours", example: "8.5" },
    { name: "Overtime Hours", field: "overtimeHours", type: "decimal", required: false, description: "Overtime hours", example: "1.5" },
    { name: "Notes", field: "notes", type: "string", required: false, description: "Additional notes", example: "WFH" }
  ],
  validationRules: [
    { type: "unique_combination", fields: ["employeeId", "date"], message: "Only one attendance record per employee per day" }
  ],
  version: "1.0.0",
  createdAt: /* @__PURE__ */ new Date(),
  updatedAt: /* @__PURE__ */ new Date()
};
var SALARY_TEMPLATE = {
  id: "salary-template-v1",
  name: "Salary Import Template",
  entityType: "SALARIES",
  description: "Template for importing salary records",
  columns: [
    { name: "Employee ID", field: "employeeId", type: "string", required: true, description: "Employee identifier", example: "EMP001" },
    { name: "Effective Date", field: "effectiveDate", type: "date", required: true, description: "Salary effective date", example: "2024-01-01" },
    { name: "Basic Salary", field: "basicSalary", type: "currency", required: true, description: "Monthly basic salary", example: "5000" },
    { name: "HRA", field: "allowances.hra", type: "currency", required: false, description: "Housing allowance", example: "1000" },
    { name: "Transport", field: "allowances.transport", type: "currency", required: false, description: "Transport allowance", example: "500" },
    { name: "Medical", field: "allowances.medical", type: "currency", required: false, description: "Medical allowance", example: "300" },
    { name: "Tax", field: "deductions.tax", type: "currency", required: false, description: "Tax deduction", example: "800" },
    { name: "Insurance", field: "deductions.insurance", type: "currency", required: false, description: "Insurance deduction", example: "200" },
    { name: "Currency", field: "currency", type: "string", required: false, description: "Currency code", example: "USD" }
  ],
  validationRules: [],
  version: "1.0.0",
  createdAt: /* @__PURE__ */ new Date(),
  updatedAt: /* @__PURE__ */ new Date()
};

// src/parser.ts
var XLSX = __toESM(require("xlsx"));
var import_sync = require("csv-parse/sync");
var import_date_fns = require("date-fns");
var FileParser = class {
  dateFormats = [
    "yyyy-MM-dd",
    "MM/dd/yyyy",
    "dd/MM/yyyy",
    "yyyy/MM/dd",
    "dd-MM-yyyy",
    "MM-dd-yyyy",
    "dd.MM.yyyy",
    "yyyy.MM.dd"
  ];
  /**
   * Parse an Excel or CSV file
   */
  async parseFile(buffer, fileType, options = {}) {
    if (fileType === "csv") {
      return this.parseCsv(buffer, options);
    } else {
      return this.parseExcel(buffer, options);
    }
  }
  /**
   * Parse Excel file
   */
  parseExcel(buffer, options) {
    const workbook = XLSX.read(buffer, {
      type: "buffer",
      cellDates: true,
      cellNF: true,
      cellStyles: true
    });
    const sheets = workbook.SheetNames;
    const selectedSheet = options.sheetName || sheets[0];
    const worksheet = workbook.Sheets[selectedSheet];
    if (!worksheet) {
      throw new Error(`Sheet "${selectedSheet}" not found`);
    }
    const headerRow = options.headerRow ?? 1;
    const startRow = options.startRow ?? headerRow + 1;
    const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1");
    const headers = [];
    for (let col = range.s.c; col <= range.e.c; col++) {
      const cellAddress = XLSX.utils.encode_cell({ r: headerRow - 1, c: col });
      const cell = worksheet[cellAddress];
      headers.push(cell ? String(cell.v).trim() : `Column ${col + 1}`);
    }
    const rows = [];
    const maxRows = options.maxPreviewRows || Infinity;
    for (let row = startRow - 1; row <= range.e.r && rows.length < maxRows; row++) {
      const rowData = [];
      let hasData = false;
      for (let col = range.s.c; col <= range.e.c; col++) {
        const cellAddress = XLSX.utils.encode_cell({ r: row, c: col });
        const cell = worksheet[cellAddress];
        if (cell) {
          hasData = true;
          rowData.push(this.extractCellValue(cell));
        } else {
          rowData.push(null);
        }
      }
      if (hasData) {
        rows.push(rowData);
      }
    }
    return {
      headers,
      rows,
      totalRows: range.e.r - startRow + 2,
      sheets,
      selectedSheet
    };
  }
  /**
   * Parse CSV file
   */
  parseCsv(buffer, options) {
    const content = buffer.toString("utf-8");
    const records = (0, import_sync.parse)(content, {
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true
    });
    if (records.length === 0) {
      throw new Error("CSV file is empty");
    }
    const headerRowIndex = (options.headerRow ?? 1) - 1;
    const startRowIndex = (options.startRow ?? 2) - 1;
    const headers = records[headerRowIndex].map(
      (h, i) => h ? String(h).trim() : `Column ${i + 1}`
    );
    const maxRows = options.maxPreviewRows || Infinity;
    const rows = records.slice(startRowIndex, startRowIndex + maxRows).map((row) => row.map((cell) => this.parseCellValue(cell)));
    return {
      headers,
      rows,
      totalRows: records.length - startRowIndex
    };
  }
  /**
   * Extract value from Excel cell
   */
  extractCellValue(cell) {
    if (cell.t === "n" && cell.v !== void 0) {
      if (cell.t === "n" && cell.w && /^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/.test(cell.w)) {
        return cell.w;
      }
      return cell.v;
    }
    if (cell.t === "d" && cell.v instanceof Date) {
      return (0, import_date_fns.format)(cell.v, "yyyy-MM-dd");
    }
    if (cell.t === "b") {
      return cell.v;
    }
    return cell.v !== void 0 ? String(cell.v).trim() : null;
  }
  /**
   * Parse a cell value from CSV
   */
  parseCellValue(value) {
    if (value === null || value === void 0 || value === "") {
      return null;
    }
    const strValue = String(value).trim();
    if (/^-?\d+(\.\d+)?$/.test(strValue)) {
      return parseFloat(strValue);
    }
    if (["true", "yes", "1"].includes(strValue.toLowerCase())) {
      return true;
    }
    if (["false", "no", "0"].includes(strValue.toLowerCase())) {
      return false;
    }
    return strValue;
  }
  /**
   * Convert raw row data to mapped object
   */
  mapRowToObject(row, headers, mappings) {
    const result = {};
    for (const mapping of mappings) {
      const sourceIndex = mapping.sourceColumnIndex;
      let value = row[sourceIndex];
      if (value !== null && value !== void 0) {
        value = this.transformValue(value, mapping);
      }
      if ((value === null || value === void 0) && mapping.defaultValue !== void 0) {
        value = mapping.defaultValue;
      }
      this.setNestedValue(result, mapping.targetField, value);
    }
    return result;
  }
  /**
   * Transform value based on field type and transformation rules
   */
  transformValue(value, mapping) {
    if (mapping.transformation) {
      value = this.applyTransformation(value, mapping.transformation);
    }
    return this.convertToType(value, mapping.targetFieldType);
  }
  /**
   * Apply field transformation
   */
  applyTransformation(value, transformation) {
    switch (transformation.type) {
      case "uppercase":
        return String(value).toUpperCase();
      case "lowercase":
        return String(value).toLowerCase();
      case "trim":
        return String(value).trim();
      case "format":
        if (transformation.format && value instanceof Date) {
          return (0, import_date_fns.format)(value, transformation.format);
        }
        return value;
      default:
        return value;
    }
  }
  /**
   * Convert value to target field type
   */
  convertToType(value, type) {
    if (value === null || value === void 0) {
      return null;
    }
    switch (type) {
      case "string":
        return String(value);
      case "number":
      case "decimal":
      case "currency":
      case "percentage":
        const num = parseFloat(String(value).replace(/[^0-9.-]/g, ""));
        return isNaN(num) ? null : num;
      case "integer":
        const int = parseInt(String(value).replace(/[^0-9-]/g, ""), 10);
        return isNaN(int) ? null : int;
      case "date":
      case "datetime":
        return this.parseDate(value);
      case "boolean":
        if (typeof value === "boolean") return value;
        const str = String(value).toLowerCase();
        if (["true", "yes", "1", "x"].includes(str)) return true;
        if (["false", "no", "0", ""].includes(str)) return false;
        return null;
      case "email":
        const email = String(value).toLowerCase().trim();
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : value;
      case "phone":
        return String(value).replace(/[^\d+\-\s()]/g, "").trim();
      default:
        return value;
    }
  }
  /**
   * Parse date from various formats
   */
  parseDate(value) {
    if (value instanceof Date && (0, import_date_fns.isValid)(value)) {
      return value;
    }
    if (typeof value === "number") {
      const date = new Date((value - 25569) * 86400 * 1e3);
      return (0, import_date_fns.isValid)(date) ? date : null;
    }
    const strValue = String(value).trim();
    for (const fmt of this.dateFormats) {
      try {
        const parsed = (0, import_date_fns.parse)(strValue, fmt, /* @__PURE__ */ new Date());
        if ((0, import_date_fns.isValid)(parsed)) {
          return parsed;
        }
      } catch {
        continue;
      }
    }
    const nativeDate = new Date(strValue);
    return (0, import_date_fns.isValid)(nativeDate) ? nativeDate : null;
  }
  /**
   * Set nested value in object (supports dot notation)
   */
  setNestedValue(obj, path, value) {
    const keys = path.split(".");
    let current = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      const key = keys[i];
      if (!(key in current)) {
        current[key] = {};
      }
      current = current[key];
    }
    current[keys[keys.length - 1]] = value;
  }
  /**
   * Auto-detect column mappings based on header names
   */
  suggestMappings(headers, templateColumns) {
    const mappings = [];
    for (const column of templateColumns) {
      const matchIndex = this.findBestMatch(headers, column.name, column.field);
      if (matchIndex !== -1) {
        mappings.push({
          sourceColumn: headers[matchIndex],
          sourceColumnIndex: matchIndex,
          targetField: column.field,
          targetFieldType: column.type,
          required: column.required
        });
      }
    }
    return mappings;
  }
  /**
   * Find best matching header for a field
   */
  findBestMatch(headers, columnName, fieldName) {
    const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const normalizedName = normalize(columnName);
    const normalizedField = normalize(fieldName);
    let index = headers.findIndex((h) => normalize(h) === normalizedName);
    if (index !== -1) return index;
    index = headers.findIndex((h) => normalize(h) === normalizedField);
    if (index !== -1) return index;
    index = headers.findIndex((h) => normalize(h).includes(normalizedName) || normalizedName.includes(normalize(h)));
    if (index !== -1) return index;
    index = headers.findIndex((h) => normalize(h).includes(normalizedField) || normalizedField.includes(normalize(h)));
    if (index !== -1) return index;
    return -1;
  }
};

// src/validator.ts
var import_zod2 = require("zod");
var ImportValidator = class {
  schemas = /* @__PURE__ */ new Map([
    ["EMPLOYEES", EmployeeImportSchema],
    ["ATTENDANCE", AttendanceImportSchema],
    ["SALARIES", SalaryImportSchema],
    ["LEAVES", LeaveImportSchema]
  ]);
  existingDataCache = /* @__PURE__ */ new Map();
  /**
   * Validate all rows in an import job
   */
  async validateAll(rows, entityType, template, options) {
    const errors = [];
    const warnings = [];
    let validRows = 0;
    let invalidRows = 0;
    this.buildCaches(rows, options);
    const schema = this.schemas.get(entityType);
    const seenValues = /* @__PURE__ */ new Map();
    for (let i = 0; i < rows.length; i++) {
      const rowNumber = i + 1;
      const row = rows[i];
      const rowResult = await this.validateRow(
        row,
        rowNumber,
        schema,
        template,
        seenValues
      );
      if (rowResult.isValid) {
        validRows++;
      } else {
        invalidRows++;
        errors.push(...rowResult.errors);
      }
      warnings.push(...rowResult.warnings);
      this.trackSeenValues(row, template.validationRules, seenValues);
      if ((options == null ? void 0 : options.maxErrors) && errors.length >= options.maxErrors) {
        break;
      }
      if ((options == null ? void 0 : options.stopOnFirstError) && errors.length > 0) {
        break;
      }
    }
    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      validRows,
      invalidRows
    };
  }
  /**
   * Validate a single row
   */
  async validateRow(row, rowNumber, schema, template, seenValues) {
    const errors = [];
    const warnings = [];
    if (schema) {
      try {
        schema.parse(row);
      } catch (error) {
        if (error instanceof import_zod2.ZodError) {
          for (const issue of error.issues) {
            errors.push({
              row: rowNumber,
              column: issue.path.join("."),
              value: this.getNestedValue(row, issue.path.join(".")),
              field: issue.path.join("."),
              errorType: issue.code,
              message: issue.message
            });
          }
        }
      }
    }
    if (template) {
      const ruleErrors = this.validateTemplateRules(
        row,
        rowNumber,
        template,
        seenValues
      );
      errors.push(...ruleErrors);
    }
    const businessWarnings = this.checkBusinessRules(row, rowNumber, template == null ? void 0 : template.entityType);
    warnings.push(...businessWarnings);
    return {
      rowNumber,
      data: row,
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }
  /**
   * Validate template-specific rules
   */
  validateTemplateRules(row, rowNumber, template, seenValues) {
    var _a, _b;
    const errors = [];
    for (const rule of template.validationRules) {
      switch (rule.type) {
        case "unique_combination":
          const key = rule.fields.map((f) => row[f]).join("|");
          const cacheKey = rule.fields.join("_");
          if ((_a = seenValues == null ? void 0 : seenValues.get(cacheKey)) == null ? void 0 : _a.has(key)) {
            errors.push({
              row: rowNumber,
              column: rule.fields.join(", "),
              value: key,
              field: rule.fields[0],
              errorType: "DUPLICATE",
              message: rule.message
            });
          }
          if ((_b = this.existingDataCache.get(cacheKey)) == null ? void 0 : _b.has(key)) {
            errors.push({
              row: rowNumber,
              column: rule.fields.join(", "),
              value: key,
              field: rule.fields[0],
              errorType: "EXISTS_IN_DATABASE",
              message: `${rule.message} - record already exists in database`
            });
          }
          break;
        case "conditional_required":
          if (rule.condition) {
            const conditionMet = this.evaluateCondition(row, rule.condition);
            if (conditionMet) {
              for (const field of rule.fields) {
                if (!row[field]) {
                  errors.push({
                    row: rowNumber,
                    column: field,
                    value: null,
                    field,
                    errorType: "CONDITIONAL_REQUIRED",
                    message: rule.message
                  });
                }
              }
            }
          }
          break;
        case "cross_field":
          const crossFieldError = this.validateCrossField(row, rule);
          if (crossFieldError) {
            errors.push({
              row: rowNumber,
              column: rule.fields.join(", "),
              value: rule.fields.map((f) => row[f]).join(", "),
              field: rule.fields[0],
              errorType: "CROSS_FIELD_VALIDATION",
              message: rule.message
            });
          }
          break;
      }
    }
    return errors;
  }
  /**
   * Check business rules and return warnings
   */
  checkBusinessRules(row, rowNumber, entityType) {
    const warnings = [];
    if (entityType === "EMPLOYEES") {
      if (row.salary && (row.salary < 1e3 || row.salary > 5e5)) {
        warnings.push({
          row: rowNumber,
          column: "salary",
          value: row.salary,
          field: "salary",
          warningType: "UNUSUAL_VALUE",
          message: "Salary value seems unusual. Please verify."
        });
      }
      if (row.hireDate && new Date(row.hireDate) > /* @__PURE__ */ new Date()) {
        warnings.push({
          row: rowNumber,
          column: "hireDate",
          value: row.hireDate,
          field: "hireDate",
          warningType: "FUTURE_DATE",
          message: "Hire date is in the future."
        });
      }
    }
    if (entityType === "ATTENDANCE") {
      if (row.workHours && row.workHours > 12) {
        warnings.push({
          row: rowNumber,
          column: "workHours",
          value: row.workHours,
          field: "workHours",
          warningType: "UNUSUAL_VALUE",
          message: "Work hours exceed 12. Please verify."
        });
      }
    }
    return warnings;
  }
  /**
   * Evaluate a condition string against row data
   */
  evaluateCondition(row, condition) {
    const match = condition.match(/(\w+)\s*(=|!=|>|<|>=|<=)\s*(.+)/);
    if (!match) return false;
    const [, field, operator, value] = match;
    const fieldValue = row[field];
    switch (operator) {
      case "=":
        return String(fieldValue) === value;
      case "!=":
        return String(fieldValue) !== value;
      case ">":
        return Number(fieldValue) > Number(value);
      case "<":
        return Number(fieldValue) < Number(value);
      case ">=":
        return Number(fieldValue) >= Number(value);
      case "<=":
        return Number(fieldValue) <= Number(value);
      default:
        return false;
    }
  }
  /**
   * Validate cross-field relationships
   */
  validateCrossField(row, rule) {
    if (rule.fields.includes("startDate") && rule.fields.includes("endDate")) {
      const start = new Date(row.startDate);
      const end = new Date(row.endDate);
      return start > end;
    }
    if (rule.fields.includes("clockIn") && rule.fields.includes("clockOut")) {
      const clockIn = row.clockIn;
      const clockOut = row.clockOut;
      if (clockIn && clockOut) {
        return clockIn > clockOut;
      }
    }
    return false;
  }
  /**
   * Build caches for existing data
   */
  buildCaches(rows, options) {
    this.existingDataCache.clear();
    if (options == null ? void 0 : options.existingEmployeeIds) {
      this.existingDataCache.set("employeeId", new Set(options.existingEmployeeIds));
    }
    if (options == null ? void 0 : options.existingEmails) {
      this.existingDataCache.set("email", new Set(options.existingEmails));
    }
  }
  /**
   * Track seen values for uniqueness validation within the import
   */
  trackSeenValues(row, rules, seenValues) {
    for (const rule of rules) {
      if (rule.type === "unique_combination") {
        const key = rule.fields.map((f) => row[f]).join("|");
        const cacheKey = rule.fields.join("_");
        if (!seenValues.has(cacheKey)) {
          seenValues.set(cacheKey, /* @__PURE__ */ new Set());
        }
        seenValues.get(cacheKey).add(key);
      }
    }
  }
  /**
   * Get nested value from object
   */
  getNestedValue(obj, path) {
    return path.split(".").reduce((current, key) => current == null ? void 0 : current[key], obj);
  }
  /**
   * Add custom validation schema
   */
  addSchema(entityType, schema) {
    this.schemas.set(entityType, schema);
  }
  /**
   * Set existing data for uniqueness checks
   */
  setExistingData(field, values) {
    this.existingDataCache.set(field, new Set(values));
  }
};

// src/processor.ts
var import_events = require("events");
var import_p_queue = __toESM(require("p-queue"));
var ImportProcessor = class extends import_events.EventEmitter {
  parser;
  validator;
  dbOps;
  queue;
  constructor(dbOps) {
    super();
    this.parser = new FileParser();
    this.validator = new ImportValidator();
    this.dbOps = dbOps;
    this.queue = new import_p_queue.default({ concurrency: 1 });
  }
  /**
   * Process an import job
   */
  async process(job, fileBuffer, options = {}) {
    var _a;
    const startTime = Date.now();
    const batchSize = options.batchSize || 100;
    const rollbackData = {
      createdIds: [],
      updatedRecords: [],
      deletedRecords: []
    };
    const errors = [];
    let processedRows = 0;
    let successRows = 0;
    let failedRows = 0;
    let skippedRows = 0;
    try {
      this.emitProgress(job, "PROCESSING", 0, 0, 0, 0);
      const parseResult = await this.parser.parseFile(
        fileBuffer,
        job.fileType,
        {
          sheetName: job.sheetName,
          headerRow: job.headerRow,
          startRow: job.startRow
        }
      );
      const totalRows = parseResult.rows.length;
      const totalBatches = Math.ceil(totalRows / batchSize);
      for (let batchNum = 0; batchNum < totalBatches; batchNum++) {
        const startIdx = batchNum * batchSize;
        const endIdx = Math.min(startIdx + batchSize, totalRows);
        const batch = parseResult.rows.slice(startIdx, endIdx);
        const mappedRows = batch.map((row, idx) => ({
          rowNumber: startIdx + idx + job.startRow,
          data: this.parser.mapRowToObject(row, parseResult.headers, job.columnMappings)
        }));
        for (const { rowNumber, data } of mappedRows) {
          try {
            if (options.dryRun) {
              successRows++;
            } else {
              const result = await this.processRow(
                data,
                job.entityType,
                job.tenantId,
                rollbackData
              );
              if (result.success) {
                successRows++;
              } else if (result.skipped) {
                skippedRows++;
              } else {
                failedRows++;
                if (result.error) {
                  errors.push({
                    row: rowNumber,
                    errorCode: result.error.code,
                    message: result.error.message,
                    details: result.error.details
                  });
                }
              }
            }
          } catch (error) {
            failedRows++;
            errors.push({
              row: rowNumber,
              errorCode: "PROCESSING_ERROR",
              message: error.message,
              details: error.stack
            });
            (_a = options.onError) == null ? void 0 : _a.call(options, {
              row: rowNumber,
              errorCode: "PROCESSING_ERROR",
              message: error.message
            });
          }
          processedRows++;
          if (processedRows % 10 === 0 || processedRows === totalRows) {
            this.emitProgress(
              job,
              "PROCESSING",
              totalRows,
              processedRows,
              successRows,
              failedRows,
              batchNum + 1,
              totalBatches
            );
          }
        }
      }
      const duration = Date.now() - startTime;
      const finalStatus = errors.length === 0 ? "COMPLETED" : "PARTIAL";
      this.emitProgress(job, finalStatus, totalRows, processedRows, successRows, failedRows);
      return {
        jobId: job.id,
        status: finalStatus,
        totalRows,
        processedRows,
        successRows,
        failedRows,
        skippedRows,
        errors,
        rollbackData,
        duration
      };
    } catch (error) {
      if (rollbackData.createdIds.length > 0) {
        await this.rollback(job.entityType, rollbackData);
      }
      return {
        jobId: job.id,
        status: "FAILED",
        totalRows: job.totalRows,
        processedRows,
        successRows,
        failedRows: failedRows + 1,
        skippedRows,
        errors: [
          ...errors,
          {
            row: 0,
            errorCode: "CRITICAL_ERROR",
            message: error.message,
            details: error.stack
          }
        ],
        rollbackData,
        duration: Date.now() - startTime
      };
    }
  }
  /**
   * Process a single row
   */
  async processRow(data, entityType, tenantId, rollbackData) {
    if (!this.dbOps) {
      return { success: true };
    }
    try {
      switch (entityType) {
        case "EMPLOYEES":
          return await this.processEmployee(data, tenantId, rollbackData);
        case "ATTENDANCE":
          return await this.processAttendance(data, tenantId, rollbackData);
        case "SALARIES":
          return await this.processSalary(data, tenantId, rollbackData);
        case "LEAVES":
          return await this.processLeave(data, tenantId, rollbackData);
        default:
          return { success: false, error: { code: "UNSUPPORTED_ENTITY", message: `Entity type ${entityType} not supported` } };
      }
    } catch (error) {
      return {
        success: false,
        error: {
          code: "DB_ERROR",
          message: error.message,
          details: error
        }
      };
    }
  }
  async processEmployee(data, tenantId, rollbackData) {
    const existing = await this.dbOps.findEmployeeByEmployeeId(data.employeeId, tenantId);
    if (existing) {
      const previousData = { ...existing };
      await this.dbOps.updateEmployee(existing.id, data);
      rollbackData.updatedRecords.push({ id: existing.id, previousData });
    } else {
      const result = await this.dbOps.createEmployee(data, tenantId);
      rollbackData.createdIds.push(result.id);
    }
    return { success: true };
  }
  async processAttendance(data, tenantId, rollbackData) {
    const result = await this.dbOps.createAttendance(data, tenantId);
    rollbackData.createdIds.push(result.id);
    return { success: true };
  }
  async processSalary(data, tenantId, rollbackData) {
    const result = await this.dbOps.createSalary(data, tenantId);
    rollbackData.createdIds.push(result.id);
    return { success: true };
  }
  async processLeave(data, tenantId, rollbackData) {
    const result = await this.dbOps.createLeave(data, tenantId);
    rollbackData.createdIds.push(result.id);
    return { success: true };
  }
  /**
   * Rollback an import
   */
  async rollback(entityType, rollbackData) {
    console.log("Rolling back import:", {
      entityType,
      createdIds: rollbackData.createdIds.length,
      updatedRecords: rollbackData.updatedRecords.length
    });
  }
  /**
   * Emit progress event
   */
  emitProgress(job, status, totalRows, processedRows, successRows, failedRows, currentBatch, totalBatches) {
    const progress = {
      jobId: job.id,
      status,
      totalRows,
      processedRows,
      successRows,
      failedRows,
      percentage: totalRows > 0 ? Math.round(processedRows / totalRows * 100) : 0,
      currentBatch: currentBatch || 0,
      totalBatches: totalBatches || 0
    };
    this.emit("progress", progress);
  }
  /**
   * Generate preview for an import job
   */
  async generatePreview(fileBuffer, fileType, entityType, options = {}) {
    const parseResult = await this.parser.parseFile(fileBuffer, fileType, {
      ...options,
      maxPreviewRows: options.maxPreviewRows || 10
    });
    const template = this.getTemplate(entityType);
    const suggestedMappings = template ? this.parser.suggestMappings(parseResult.headers, template.columns) : [];
    return {
      sheets: parseResult.sheets || [],
      selectedSheet: parseResult.selectedSheet || "",
      headers: parseResult.headers,
      sampleRows: parseResult.rows,
      totalRows: parseResult.totalRows,
      suggestedMappings
    };
  }
  getTemplate(entityType) {
    const templates = {
      EMPLOYEES: {
        columns: [
          { name: "Employee ID", field: "employeeId", type: "string", required: true },
          { name: "First Name", field: "firstName", type: "string", required: true },
          { name: "Last Name", field: "lastName", type: "string", required: true },
          { name: "Email", field: "email", type: "email", required: true },
          { name: "Phone", field: "phone", type: "phone", required: false },
          { name: "Hire Date", field: "hireDate", type: "date", required: true }
        ]
      },
      ATTENDANCE: {
        columns: [
          { name: "Employee ID", field: "employeeId", type: "string", required: true },
          { name: "Date", field: "date", type: "date", required: true },
          { name: "Status", field: "status", type: "enum", required: true }
        ]
      }
    };
    return templates[entityType];
  }
};

// src/index.ts
var import_uuid = require("uuid");
var ImportService = class {
  parser;
  validator;
  processor;
  config;
  // In-memory job storage (replace with database in production)
  jobs = /* @__PURE__ */ new Map();
  // Templates
  templates = /* @__PURE__ */ new Map([
    ["EMPLOYEES", EMPLOYEE_TEMPLATE],
    ["ATTENDANCE", ATTENDANCE_TEMPLATE],
    ["SALARIES", SALARY_TEMPLATE]
  ]);
  constructor(config = {}) {
    this.config = {
      maxFileSize: 50 * 1024 * 1024,
      // 50MB default
      allowedFileTypes: ["xlsx", "xls", "csv"],
      maxPreviewRows: 100,
      ...config
    };
    this.parser = new FileParser();
    this.validator = new ImportValidator();
    this.processor = new ImportProcessor(config.dbOperations);
  }
  /**
   * Create a new import job
   */
  async createJob(tenantId, userId, entityType, fileName, fileSize, fileType, fileUrl) {
    var _a;
    if (!((_a = this.config.allowedFileTypes) == null ? void 0 : _a.includes(fileType))) {
      throw new Error(`File type ${fileType} not allowed`);
    }
    if (this.config.maxFileSize && fileSize > this.config.maxFileSize) {
      throw new Error(`File size exceeds maximum allowed (${this.config.maxFileSize} bytes)`);
    }
    const job = {
      id: (0, import_uuid.v4)(),
      tenantId,
      userId,
      entityType,
      status: "PENDING",
      fileName,
      fileSize,
      fileType,
      fileUrl,
      columnMappings: [],
      headerRow: 1,
      startRow: 2,
      totalRows: 0,
      processedRows: 0,
      successRows: 0,
      failedRows: 0,
      skippedRows: 0,
      validationErrors: [],
      validationWarnings: [],
      processingErrors: [],
      createdAt: /* @__PURE__ */ new Date(),
      rollbackAvailable: false,
      version: 1
    };
    this.jobs.set(job.id, job);
    return job;
  }
  /**
   * Generate preview for an import job
   */
  async getPreview(jobId, fileBuffer, options) {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }
    const preview = await this.processor.generatePreview(
      fileBuffer,
      job.fileType,
      job.entityType,
      {
        ...options,
        maxPreviewRows: this.config.maxPreviewRows
      }
    );
    if (options == null ? void 0 : options.sheetName) job.sheetName = options.sheetName;
    if (options == null ? void 0 : options.headerRow) job.headerRow = options.headerRow;
    if (options == null ? void 0 : options.startRow) job.startRow = options.startRow;
    job.totalRows = preview.totalRows;
    job.columnMappings = preview.suggestedMappings;
    return {
      jobId,
      fileName: job.fileName,
      sheets: preview.sheets,
      selectedSheet: preview.selectedSheet,
      headers: preview.headers,
      sampleRows: preview.sampleRows,
      totalRows: preview.totalRows,
      suggestedMappings: preview.suggestedMappings,
      validationSummary: {
        totalErrors: 0,
        totalWarnings: 0,
        errorsByField: {},
        warningsByField: {}
      },
      previewErrors: [],
      previewWarnings: []
    };
  }
  /**
   * Update column mappings for a job
   */
  async updateMappings(jobId, mappings) {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }
    job.columnMappings = mappings;
    return job;
  }
  /**
   * Validate import data
   */
  async validate(jobId, fileBuffer) {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }
    job.status = "VALIDATING";
    try {
      const parseResult = await this.parser.parseFile(fileBuffer, job.fileType, {
        sheetName: job.sheetName,
        headerRow: job.headerRow,
        startRow: job.startRow
      });
      const mappedRows = parseResult.rows.map(
        (row) => this.parser.mapRowToObject(row, parseResult.headers, job.columnMappings)
      );
      const template = this.templates.get(job.entityType);
      if (!template) {
        throw new Error(`No template found for entity type ${job.entityType}`);
      }
      const validationResult = await this.validator.validateAll(
        mappedRows,
        job.entityType,
        template
      );
      job.validationErrors = validationResult.errors;
      job.validationWarnings = validationResult.warnings;
      job.status = validationResult.isValid ? "VALIDATED" : "PENDING";
      return job;
    } catch (error) {
      job.status = "FAILED";
      job.processingErrors.push({
        row: 0,
        errorCode: "VALIDATION_ERROR",
        message: error.message
      });
      throw error;
    }
  }
  /**
   * Process an import job
   */
  async processJob(jobId, fileBuffer, options) {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }
    if (job.status !== "VALIDATED" && job.validationErrors.length > 0) {
      throw new Error("Cannot process job with validation errors");
    }
    this.processor.on("progress", (progress) => {
      job.status = progress.status;
      job.processedRows = progress.processedRows;
      job.successRows = progress.successRows;
      job.failedRows = progress.failedRows;
    });
    const result = await this.processor.process(job, fileBuffer, options);
    job.status = result.status;
    job.processedRows = result.processedRows;
    job.successRows = result.successRows;
    job.failedRows = result.failedRows;
    job.skippedRows = result.skippedRows;
    job.processingErrors = result.errors;
    job.rollbackData = result.rollbackData;
    job.rollbackAvailable = result.rollbackData.createdIds.length > 0;
    job.completedAt = /* @__PURE__ */ new Date();
    return result;
  }
  /**
   * Get job by ID
   */
  getJob(jobId) {
    return this.jobs.get(jobId);
  }
  /**
   * Get all jobs for a tenant
   */
  getJobsByTenant(tenantId) {
    return Array.from(this.jobs.values()).filter((job) => job.tenantId === tenantId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  /**
   * Get template for entity type
   */
  getTemplate(entityType) {
    return this.templates.get(entityType);
  }
  /**
   * Get all available templates
   */
  getTemplates() {
    return Array.from(this.templates.values());
  }
  /**
   * Download template as Excel
   */
  generateTemplateExcel(entityType) {
    const template = this.templates.get(entityType);
    if (!template) {
      throw new Error(`Template not found for ${entityType}`);
    }
    return Buffer.from("");
  }
  /**
   * Cancel a job
   */
  async cancelJob(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }
    if (["COMPLETED", "FAILED", "CANCELLED"].includes(job.status)) {
      throw new Error("Cannot cancel completed or failed job");
    }
    job.status = "CANCELLED";
  }
  /**
   * Rollback a completed import
   */
  async rollbackJob(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }
    if (!job.rollbackAvailable || !job.rollbackData) {
      throw new Error("Rollback not available for this job");
    }
    await this.processor.rollback(job.entityType, job.rollbackData);
    job.status = "ROLLED_BACK";
    job.rollbackAvailable = false;
  }
};
var importService = new ImportService();
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ATTENDANCE_TEMPLATE,
  AttendanceImportSchema,
  EMPLOYEE_TEMPLATE,
  EmployeeImportSchema,
  FileParser,
  ImportProcessor,
  ImportService,
  ImportValidator,
  LeaveImportSchema,
  SALARY_TEMPLATE,
  SalaryImportSchema,
  importService
});
