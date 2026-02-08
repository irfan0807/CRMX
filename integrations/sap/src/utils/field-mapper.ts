/**
 * Field Mapper Utility
 * Handles field mapping and transformation between SAP and CRM
 */

import { FieldMappingConfig, FieldTransformation } from '../config/types';
import { get, set } from 'lodash';

export class FieldMapper {
  private mappings: FieldMappingConfig[];
  private lookupCache: Map<string, Map<string, any>> = new Map();

  constructor(mappings: FieldMappingConfig[]) {
    this.mappings = mappings.filter(m => m.enabled);
  }

  /**
   * Map SAP data to CRM format
   */
  mapToCRM(sapData: Record<string, any>): Record<string, any> {
    const result: Record<string, any> = {};

    for (const mapping of this.mappings) {
      try {
        const sapValue = get(sapData, mapping.sapField);
        
        if (sapValue === undefined || sapValue === null) {
          if (mapping.required && mapping.defaultValue !== undefined) {
            set(result, mapping.crmField, mapping.defaultValue);
          }
          continue;
        }

        const transformedValue = this.applyTransformation(
          sapValue,
          mapping.transformation,
          'TO_CRM'
        );

        set(result, mapping.crmField, transformedValue);
      } catch (error) {
        console.error(`Field mapping error for ${mapping.sapField}:`, error);
        
        if (mapping.required && mapping.defaultValue !== undefined) {
          set(result, mapping.crmField, mapping.defaultValue);
        }
      }
    }

    return result;
  }

  /**
   * Map CRM data to SAP format
   */
  mapToSAP(crmData: Record<string, any>): Record<string, any> {
    const result: Record<string, any> = {};

    for (const mapping of this.mappings) {
      try {
        const crmValue = get(crmData, mapping.crmField);
        
        if (crmValue === undefined || crmValue === null) {
          if (mapping.required && mapping.defaultValue !== undefined) {
            set(result, mapping.sapField, mapping.defaultValue);
          }
          continue;
        }

        const transformedValue = this.applyTransformation(
          crmValue,
          mapping.transformation,
          'TO_SAP'
        );

        set(result, mapping.sapField, transformedValue);
      } catch (error) {
        console.error(`Field mapping error for ${mapping.crmField}:`, error);
      }
    }

    return result;
  }

  private applyTransformation(
    value: any,
    transformation: FieldTransformation | undefined,
    direction: 'TO_CRM' | 'TO_SAP'
  ): any {
    if (!transformation) return value;

    switch (transformation.type) {
      case 'DIRECT':
        return value;

      case 'LOOKUP':
        return this.applyLookup(value, transformation, direction);

      case 'FORMULA':
        return this.applyFormula(value, transformation.formula);

      case 'CUSTOM':
        return this.applyCustomTransformation(value, transformation.customFunction);

      default:
        return value;
    }
  }

  private applyLookup(
    value: any,
    transformation: FieldTransformation,
    direction: 'TO_CRM' | 'TO_SAP'
  ): any {
    // Check value mappings first
    if (transformation.valueMappings && transformation.valueMappings.length > 0) {
      if (direction === 'TO_CRM') {
        const mapping = transformation.valueMappings.find(m => m.sapValue === String(value));
        return mapping?.crmValue ?? value;
      } else {
        const mapping = transformation.valueMappings.find(m => m.crmValue === String(value));
        return mapping?.sapValue ?? value;
      }
    }

    // Use lookup table if configured
    if (transformation.lookupTable) {
      const cacheKey = `${transformation.lookupTable}:${transformation.lookupKeyField}`;
      const cache = this.lookupCache.get(cacheKey);
      
      if (cache) {
        return cache.get(String(value)) ?? value;
      }
    }

    return value;
  }

  private applyFormula(value: any, formula?: string): any {
    if (!formula) return value;

    try {
      // Simple formula evaluation
      // Supports basic operations: UPPER, LOWER, TRIM, CONCAT, SUBSTRING, etc.
      const formulaUpper = formula.toUpperCase();

      if (formulaUpper.startsWith('UPPER')) {
        return String(value).toUpperCase();
      }

      if (formulaUpper.startsWith('LOWER')) {
        return String(value).toLowerCase();
      }

      if (formulaUpper.startsWith('TRIM')) {
        return String(value).trim();
      }

      if (formulaUpper.startsWith('SUBSTRING')) {
        const match = formula.match(/SUBSTRING\((\d+),(\d+)\)/i);
        if (match) {
          return String(value).substring(parseInt(match[1]), parseInt(match[2]));
        }
      }

      if (formulaUpper.startsWith('DATE_FORMAT')) {
        const date = new Date(value);
        // Default to ISO format
        return date.toISOString().split('T')[0];
      }

      if (formulaUpper.startsWith('NUMBER')) {
        return parseFloat(value) || 0;
      }

      if (formulaUpper.startsWith('BOOLEAN')) {
        return value === 'X' || value === '1' || value === 'true' || value === true;
      }

      return value;
    } catch (error) {
      console.error('Formula evaluation error:', error);
      return value;
    }
  }

  private applyCustomTransformation(value: any, customFunction?: string): any {
    if (!customFunction) return value;

    // Custom functions would be registered and executed here
    // For security, only allow pre-registered functions
    const registeredFunctions: Record<string, (v: any) => any> = {
      'formatPhone': (v) => String(v).replace(/\D/g, ''),
      'formatEmail': (v) => String(v).toLowerCase().trim(),
      'parseAmount': (v) => parseFloat(String(v).replace(/[^0-9.-]/g, '')),
      'booleanToX': (v) => v ? 'X' : '',
      'xToBoolean': (v) => v === 'X' || v === 'x',
    };

    const fn = registeredFunctions[customFunction];
    return fn ? fn(value) : value;
  }

  /**
   * Load lookup data into cache
   */
  loadLookupData(tableName: string, keyField: string, data: any[]): void {
    const cacheKey = `${tableName}:${keyField}`;
    const cache = new Map<string, any>();
    
    data.forEach(item => {
      const key = String(get(item, keyField));
      cache.set(key, item);
    });
    
    this.lookupCache.set(cacheKey, cache);
  }

  /**
   * Validate data against mapping rules
   */
  validate(data: Record<string, any>, direction: 'SAP' | 'CRM'): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    for (const mapping of this.mappings) {
      const fieldName = direction === 'SAP' ? mapping.sapField : mapping.crmField;
      const value = get(data, fieldName);

      // Required check
      if (mapping.required && (value === undefined || value === null || value === '')) {
        errors.push({
          field: fieldName,
          rule: 'REQUIRED',
          message: `Field ${fieldName} is required`,
        });
        continue;
      }

      // Validation rules
      if (mapping.validationRules) {
        for (const rule of mapping.validationRules) {
          const isValid = this.checkValidationRule(value, rule);
          
          if (!isValid) {
            errors.push({
              field: fieldName,
              rule: rule.type,
              message: rule.message,
              value,
            });
          }
        }
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  private checkValidationRule(value: any, rule: any): boolean {
    if (value === undefined || value === null) return true;

    switch (rule.type) {
      case 'REGEX':
        return new RegExp(rule.value).test(String(value));

      case 'RANGE':
        const num = parseFloat(value);
        return num >= rule.value.min && num <= rule.value.max;

      case 'ENUM':
        return rule.value.includes(value);

      case 'CUSTOM':
        // Custom validation functions
        return true;

      default:
        return true;
    }
  }
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  field: string;
  rule: string;
  message: string;
  value?: any;
}

export interface ValidationWarning {
  field: string;
  message: string;
}
