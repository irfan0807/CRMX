/**
 * Workflow Condition Evaluator
 * Evaluates conditions against workflow data
 */
import { WorkflowCondition, StepCondition } from './types';
export declare class ConditionEvaluator {
    /**
     * Evaluate a single condition against data
     */
    static evaluateCondition(condition: WorkflowCondition | StepCondition, data: Record<string, any>): boolean;
    /**
     * Evaluate multiple conditions with AND/OR logic
     */
    static evaluateConditions(conditions: (WorkflowCondition | StepCondition)[], data: Record<string, any>): boolean;
    /**
     * Get field value from data using JSONPath or dot notation
     */
    private static getFieldValue;
    /**
     * Compare values based on operator
     */
    private static compare;
    /**
     * Validate a condition configuration
     */
    static validateCondition(condition: WorkflowCondition | StepCondition): string[];
    /**
     * Create a condition builder for fluent API
     */
    static builder(): ConditionBuilder;
}
/**
 * Fluent API for building conditions
 */
export declare class ConditionBuilder {
    private conditions;
    field(fieldName: string): ConditionFieldBuilder;
    addCondition(condition: WorkflowCondition): ConditionBuilder;
    build(): WorkflowCondition[];
}
declare class ConditionFieldBuilder {
    private builder;
    private fieldName;
    constructor(builder: ConditionBuilder, fieldName: string);
    equals(value: any, logic?: 'AND' | 'OR'): ConditionBuilder;
    notEquals(value: any, logic?: 'AND' | 'OR'): ConditionBuilder;
    greaterThan(value: number, logic?: 'AND' | 'OR'): ConditionBuilder;
    lessThan(value: number, logic?: 'AND' | 'OR'): ConditionBuilder;
    in(values: any[], logic?: 'AND' | 'OR'): ConditionBuilder;
    between(min: number, max: number, logic?: 'AND' | 'OR'): ConditionBuilder;
    contains(value: string, logic?: 'AND' | 'OR'): ConditionBuilder;
    isNull(logic?: 'AND' | 'OR'): ConditionBuilder;
    isNotNull(logic?: 'AND' | 'OR'): ConditionBuilder;
}
export default ConditionEvaluator;
