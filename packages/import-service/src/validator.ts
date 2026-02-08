/**
 * Import Validator
 * Validates import data against schemas and business rules
 */

import { ZodSchema, ZodError } from 'zod';
import {
  ImportJob,
  ColumnMapping,
  ValidationError,
  ValidationWarning,
  ImportTemplate,
  TemplateValidationRule,
  EmployeeImportSchema,
  AttendanceImportSchema,
  SalaryImportSchema,
  LeaveImportSchema,
  ImportEntityType,
} from './types';

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
  validRows: number;
  invalidRows: number;
}

export interface ValidatedRow {
  rowNumber: number;
  data: Record<string, any>;
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export class ImportValidator {
  private schemas: Map<ImportEntityType, ZodSchema> = new Map([
    ['EMPLOYEES', EmployeeImportSchema],
    ['ATTENDANCE', AttendanceImportSchema],
    ['SALARIES', SalaryImportSchema],
    ['LEAVES', LeaveImportSchema],
  ]);

  private existingDataCache: Map<string, Set<string>> = new Map();

  /**
   * Validate all rows in an import job
   */
  async validateAll(
    rows: Record<string, any>[],
    entityType: ImportEntityType,
    template: ImportTemplate,
    options?: {
      existingEmployeeIds?: string[];
      existingEmails?: string[];
      stopOnFirstError?: boolean;
      maxErrors?: number;
    }
  ): Promise<ValidationResult> {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    let validRows = 0;
    let invalidRows = 0;

    // Build caches for uniqueness checks
    this.buildCaches(rows, options);

    const schema = this.schemas.get(entityType);
    const seenValues = new Map<string, Set<string>>();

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

      // Track seen values for uniqueness
      this.trackSeenValues(row, template.validationRules, seenValues);

      // Check max errors
      if (options?.maxErrors && errors.length >= options.maxErrors) {
        break;
      }

      // Stop on first error if requested
      if (options?.stopOnFirstError && errors.length > 0) {
        break;
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      validRows,
      invalidRows,
    };
  }

  /**
   * Validate a single row
   */
  async validateRow(
    row: Record<string, any>,
    rowNumber: number,
    schema?: ZodSchema,
    template?: ImportTemplate,
    seenValues?: Map<string, Set<string>>
  ): Promise<ValidatedRow> {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Schema validation
    if (schema) {
      try {
        schema.parse(row);
      } catch (error) {
        if (error instanceof ZodError) {
          for (const issue of error.issues) {
            errors.push({
              row: rowNumber,
              column: issue.path.join('.'),
              value: this.getNestedValue(row, issue.path.join('.')),
              field: issue.path.join('.'),
              errorType: issue.code,
              message: issue.message,
            });
          }
        }
      }
    }

    // Template validation rules
    if (template) {
      const ruleErrors = this.validateTemplateRules(
        row,
        rowNumber,
        template,
        seenValues
      );
      errors.push(...ruleErrors);
    }

    // Business rule validations
    const businessWarnings = this.checkBusinessRules(row, rowNumber, template?.entityType);
    warnings.push(...businessWarnings);

    return {
      rowNumber,
      data: row,
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Validate template-specific rules
   */
  private validateTemplateRules(
    row: Record<string, any>,
    rowNumber: number,
    template: ImportTemplate,
    seenValues?: Map<string, Set<string>>
  ): ValidationError[] {
    const errors: ValidationError[] = [];

    for (const rule of template.validationRules) {
      switch (rule.type) {
        case 'unique_combination':
          const key = rule.fields.map(f => row[f]).join('|');
          const cacheKey = rule.fields.join('_');
          
          if (seenValues?.get(cacheKey)?.has(key)) {
            errors.push({
              row: rowNumber,
              column: rule.fields.join(', '),
              value: key,
              field: rule.fields[0],
              errorType: 'DUPLICATE',
              message: rule.message,
            });
          }
          
          // Check against existing data
          if (this.existingDataCache.get(cacheKey)?.has(key)) {
            errors.push({
              row: rowNumber,
              column: rule.fields.join(', '),
              value: key,
              field: rule.fields[0],
              errorType: 'EXISTS_IN_DATABASE',
              message: `${rule.message} - record already exists in database`,
            });
          }
          break;

        case 'conditional_required':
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
                    errorType: 'CONDITIONAL_REQUIRED',
                    message: rule.message,
                  });
                }
              }
            }
          }
          break;

        case 'cross_field':
          const crossFieldError = this.validateCrossField(row, rule);
          if (crossFieldError) {
            errors.push({
              row: rowNumber,
              column: rule.fields.join(', '),
              value: rule.fields.map(f => row[f]).join(', '),
              field: rule.fields[0],
              errorType: 'CROSS_FIELD_VALIDATION',
              message: rule.message,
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
  private checkBusinessRules(
    row: Record<string, any>,
    rowNumber: number,
    entityType?: ImportEntityType
  ): ValidationWarning[] {
    const warnings: ValidationWarning[] = [];

    if (entityType === 'EMPLOYEES') {
      // Check for unusual salary
      if (row.salary && (row.salary < 1000 || row.salary > 500000)) {
        warnings.push({
          row: rowNumber,
          column: 'salary',
          value: row.salary,
          field: 'salary',
          warningType: 'UNUSUAL_VALUE',
          message: 'Salary value seems unusual. Please verify.',
        });
      }

      // Check for future hire date
      if (row.hireDate && new Date(row.hireDate) > new Date()) {
        warnings.push({
          row: rowNumber,
          column: 'hireDate',
          value: row.hireDate,
          field: 'hireDate',
          warningType: 'FUTURE_DATE',
          message: 'Hire date is in the future.',
        });
      }
    }

    if (entityType === 'ATTENDANCE') {
      // Check work hours
      if (row.workHours && row.workHours > 12) {
        warnings.push({
          row: rowNumber,
          column: 'workHours',
          value: row.workHours,
          field: 'workHours',
          warningType: 'UNUSUAL_VALUE',
          message: 'Work hours exceed 12. Please verify.',
        });
      }
    }

    return warnings;
  }

  /**
   * Evaluate a condition string against row data
   */
  private evaluateCondition(row: Record<string, any>, condition: string): boolean {
    // Simple condition evaluator
    // Supports: field=value, field!=value, field>value, field<value
    const match = condition.match(/(\w+)\s*(=|!=|>|<|>=|<=)\s*(.+)/);
    if (!match) return false;

    const [, field, operator, value] = match;
    const fieldValue = row[field];

    switch (operator) {
      case '=':
        return String(fieldValue) === value;
      case '!=':
        return String(fieldValue) !== value;
      case '>':
        return Number(fieldValue) > Number(value);
      case '<':
        return Number(fieldValue) < Number(value);
      case '>=':
        return Number(fieldValue) >= Number(value);
      case '<=':
        return Number(fieldValue) <= Number(value);
      default:
        return false;
    }
  }

  /**
   * Validate cross-field relationships
   */
  private validateCrossField(row: Record<string, any>, rule: TemplateValidationRule): boolean {
    // Common cross-field validations
    if (rule.fields.includes('startDate') && rule.fields.includes('endDate')) {
      const start = new Date(row.startDate);
      const end = new Date(row.endDate);
      return start > end; // Returns true if invalid (start > end)
    }

    if (rule.fields.includes('clockIn') && rule.fields.includes('clockOut')) {
      // Parse time strings
      const clockIn = row.clockIn;
      const clockOut = row.clockOut;
      if (clockIn && clockOut) {
        return clockIn > clockOut; // Returns true if invalid
      }
    }

    return false;
  }

  /**
   * Build caches for existing data
   */
  private buildCaches(
    rows: Record<string, any>[],
    options?: {
      existingEmployeeIds?: string[];
      existingEmails?: string[];
    }
  ): void {
    this.existingDataCache.clear();

    if (options?.existingEmployeeIds) {
      this.existingDataCache.set('employeeId', new Set(options.existingEmployeeIds));
    }

    if (options?.existingEmails) {
      this.existingDataCache.set('email', new Set(options.existingEmails));
    }
  }

  /**
   * Track seen values for uniqueness validation within the import
   */
  private trackSeenValues(
    row: Record<string, any>,
    rules: TemplateValidationRule[],
    seenValues: Map<string, Set<string>>
  ): void {
    for (const rule of rules) {
      if (rule.type === 'unique_combination') {
        const key = rule.fields.map(f => row[f]).join('|');
        const cacheKey = rule.fields.join('_');

        if (!seenValues.has(cacheKey)) {
          seenValues.set(cacheKey, new Set());
        }
        seenValues.get(cacheKey)!.add(key);
      }
    }
  }

  /**
   * Get nested value from object
   */
  private getNestedValue(obj: any, path: string): any {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  }

  /**
   * Add custom validation schema
   */
  addSchema(entityType: ImportEntityType, schema: ZodSchema): void {
    this.schemas.set(entityType, schema);
  }

  /**
   * Set existing data for uniqueness checks
   */
  setExistingData(field: string, values: string[]): void {
    this.existingDataCache.set(field, new Set(values));
  }
}
