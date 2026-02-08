/**
 * Workflow Condition Evaluator
 * Evaluates conditions against workflow data
 */

import { JSONPath } from 'jsonpath-plus';
import { 
  WorkflowCondition, 
  StepCondition, 
  ConditionOperator 
} from './types';

export class ConditionEvaluator {
  /**
   * Evaluate a single condition against data
   */
  static evaluateCondition(
    condition: WorkflowCondition | StepCondition,
    data: Record<string, any>
  ): boolean {
    const fieldValue = this.getFieldValue(condition.field, data);
    return this.compare(fieldValue, condition.operator, condition.value);
  }

  /**
   * Evaluate multiple conditions with AND/OR logic
   */
  static evaluateConditions(
    conditions: (WorkflowCondition | StepCondition)[],
    data: Record<string, any>
  ): boolean {
    if (!conditions || conditions.length === 0) return true;

    let result = this.evaluateCondition(conditions[0], data);

    for (let i = 1; i < conditions.length; i++) {
      const condition = conditions[i];
      const conditionResult = this.evaluateCondition(condition, data);
      
      if (condition.logic === 'OR') {
        result = result || conditionResult;
      } else {
        // Default to AND
        result = result && conditionResult;
      }
    }

    return result;
  }

  /**
   * Get field value from data using JSONPath or dot notation
   */
  private static getFieldValue(field: string, data: Record<string, any>): any {
    // Try JSONPath first
    if (field.startsWith('$')) {
      const results = JSONPath({ path: field, json: data });
      return results.length > 0 ? results[0] : undefined;
    }

    // Fall back to dot notation
    return field.split('.').reduce((obj, key) => {
      return obj && obj[key] !== undefined ? obj[key] : undefined;
    }, data);
  }

  /**
   * Compare values based on operator
   */
  private static compare(
    fieldValue: any,
    operator: ConditionOperator,
    conditionValue: any
  ): boolean {
    switch (operator) {
      case 'EQUALS':
        return fieldValue === conditionValue;

      case 'NOT_EQUALS':
        return fieldValue !== conditionValue;

      case 'GREATER_THAN':
        return Number(fieldValue) > Number(conditionValue);

      case 'LESS_THAN':
        return Number(fieldValue) < Number(conditionValue);

      case 'GREATER_OR_EQUAL':
        return Number(fieldValue) >= Number(conditionValue);

      case 'LESS_OR_EQUAL':
        return Number(fieldValue) <= Number(conditionValue);

      case 'IN':
        return Array.isArray(conditionValue) && conditionValue.includes(fieldValue);

      case 'NOT_IN':
        return Array.isArray(conditionValue) && !conditionValue.includes(fieldValue);

      case 'CONTAINS':
        return String(fieldValue).toLowerCase().includes(String(conditionValue).toLowerCase());

      case 'NOT_CONTAINS':
        return !String(fieldValue).toLowerCase().includes(String(conditionValue).toLowerCase());

      case 'STARTS_WITH':
        return String(fieldValue).toLowerCase().startsWith(String(conditionValue).toLowerCase());

      case 'ENDS_WITH':
        return String(fieldValue).toLowerCase().endsWith(String(conditionValue).toLowerCase());

      case 'BETWEEN':
        if (Array.isArray(conditionValue) && conditionValue.length === 2) {
          const num = Number(fieldValue);
          return num >= Number(conditionValue[0]) && num <= Number(conditionValue[1]);
        }
        return false;

      case 'IS_NULL':
        return fieldValue === null || fieldValue === undefined;

      case 'IS_NOT_NULL':
        return fieldValue !== null && fieldValue !== undefined;

      default:
        return false;
    }
  }

  /**
   * Validate a condition configuration
   */
  static validateCondition(condition: WorkflowCondition | StepCondition): string[] {
    const errors: string[] = [];

    if (!condition.field) {
      errors.push('Condition field is required');
    }

    if (!condition.operator) {
      errors.push('Condition operator is required');
    }

    // Validate value based on operator
    if (['IN', 'NOT_IN'].includes(condition.operator) && !Array.isArray(condition.value)) {
      errors.push(`Operator ${condition.operator} requires an array value`);
    }

    if (condition.operator === 'BETWEEN') {
      if (!Array.isArray(condition.value) || condition.value.length !== 2) {
        errors.push('BETWEEN operator requires an array with exactly 2 values');
      }
    }

    if (['IS_NULL', 'IS_NOT_NULL'].includes(condition.operator) && condition.value !== undefined) {
      errors.push(`${condition.operator} operator should not have a value`);
    }

    return errors;
  }

  /**
   * Create a condition builder for fluent API
   */
  static builder(): ConditionBuilder {
    return new ConditionBuilder();
  }
}

/**
 * Fluent API for building conditions
 */
export class ConditionBuilder {
  private conditions: WorkflowCondition[] = [];

  field(fieldName: string): ConditionFieldBuilder {
    return new ConditionFieldBuilder(this, fieldName);
  }

  addCondition(condition: WorkflowCondition): ConditionBuilder {
    this.conditions.push(condition);
    return this;
  }

  build(): WorkflowCondition[] {
    return this.conditions;
  }
}

class ConditionFieldBuilder {
  constructor(
    private builder: ConditionBuilder,
    private fieldName: string
  ) {}

  equals(value: any, logic?: 'AND' | 'OR'): ConditionBuilder {
    return this.builder.addCondition({
      field: this.fieldName,
      operator: 'EQUALS',
      value,
      logic,
    });
  }

  notEquals(value: any, logic?: 'AND' | 'OR'): ConditionBuilder {
    return this.builder.addCondition({
      field: this.fieldName,
      operator: 'NOT_EQUALS',
      value,
      logic,
    });
  }

  greaterThan(value: number, logic?: 'AND' | 'OR'): ConditionBuilder {
    return this.builder.addCondition({
      field: this.fieldName,
      operator: 'GREATER_THAN',
      value,
      logic,
    });
  }

  lessThan(value: number, logic?: 'AND' | 'OR'): ConditionBuilder {
    return this.builder.addCondition({
      field: this.fieldName,
      operator: 'LESS_THAN',
      value,
      logic,
    });
  }

  in(values: any[], logic?: 'AND' | 'OR'): ConditionBuilder {
    return this.builder.addCondition({
      field: this.fieldName,
      operator: 'IN',
      value: values,
      logic,
    });
  }

  between(min: number, max: number, logic?: 'AND' | 'OR'): ConditionBuilder {
    return this.builder.addCondition({
      field: this.fieldName,
      operator: 'BETWEEN',
      value: [min, max],
      logic,
    });
  }

  contains(value: string, logic?: 'AND' | 'OR'): ConditionBuilder {
    return this.builder.addCondition({
      field: this.fieldName,
      operator: 'CONTAINS',
      value,
      logic,
    });
  }

  isNull(logic?: 'AND' | 'OR'): ConditionBuilder {
    return this.builder.addCondition({
      field: this.fieldName,
      operator: 'IS_NULL',
      value: undefined,
      logic,
    });
  }

  isNotNull(logic?: 'AND' | 'OR'): ConditionBuilder {
    return this.builder.addCondition({
      field: this.fieldName,
      operator: 'IS_NOT_NULL',
      value: undefined,
      logic,
    });
  }
}

export default ConditionEvaluator;
