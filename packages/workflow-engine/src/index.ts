/**
 * Workflow Engine Package
 * Enterprise approval workflow system
 */

export { WorkflowEngine, type WorkflowEngineDependencies, type WorkflowEngineOptions } from './engine';
export { ConditionEvaluator, ConditionBuilder } from './evaluator';
export { ApproverResolver, type ApproverResolverDependencies, type OrganizationContext, type UserInfo } from './resolver';

export {
  // Status and types
  type WorkflowStatus,
  type ApprovalAction,
  type ApproverType,
  type WorkflowType,
  type ConditionOperator,
  
  // Workflow definition
  type WorkflowDefinition,
  type WorkflowStep,
  type ApproverConfig,
  type StepCondition,
  type WorkflowCondition,
  type EscalationConfig,
  type AutoApprovalRule,
  type NotificationConfig,
  type WorkflowSettings,
  
  // Workflow instance
  type WorkflowInstance,
  type ApprovalRecord,
  type PendingApprover,
  
  // Actions
  type ApprovalRequest,
  type WorkflowCreateRequest,
  type WorkflowResult,
  type WorkflowEvent,
  
  // Schemas
  ApprovalRequestSchema,
  WorkflowCreateRequestSchema,
  
  // Defaults
  DEFAULT_WORKFLOWS,
} from './types';

// Re-export default
import { WorkflowEngine } from './engine';
export default WorkflowEngine;
