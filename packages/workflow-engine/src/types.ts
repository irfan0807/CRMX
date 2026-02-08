/**
 * Workflow Engine Types and Interfaces
 */

import { z } from 'zod';

// =====================
// Core Workflow Types
// =====================

export type WorkflowStatus = 
  | 'DRAFT'
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'ON_HOLD';

export type ApprovalAction = 
  | 'APPROVE'
  | 'REJECT'
  | 'REQUEST_INFO'
  | 'DELEGATE'
  | 'ESCALATE'
  | 'HOLD'
  | 'CANCEL';

export type ApproverType = 
  | 'USER'
  | 'ROLE'
  | 'DEPARTMENT_HEAD'
  | 'REPORTING_MANAGER'
  | 'SKIP_LEVEL_MANAGER'
  | 'HR'
  | 'FINANCE'
  | 'CUSTOM';

export type WorkflowType = 
  | 'LEAVE_REQUEST'
  | 'EXPENSE_CLAIM'
  | 'PAYROLL_APPROVAL'
  | 'SALARY_REVISION'
  | 'REIMBURSEMENT'
  | 'TRAVEL_REQUEST'
  | 'ASSET_REQUEST'
  | 'DOCUMENT_APPROVAL'
  | 'CUSTOM';

export type ConditionOperator = 
  | 'EQUALS'
  | 'NOT_EQUALS'
  | 'GREATER_THAN'
  | 'LESS_THAN'
  | 'GREATER_OR_EQUAL'
  | 'LESS_OR_EQUAL'
  | 'IN'
  | 'NOT_IN'
  | 'CONTAINS'
  | 'NOT_CONTAINS'
  | 'STARTS_WITH'
  | 'ENDS_WITH'
  | 'BETWEEN'
  | 'IS_NULL'
  | 'IS_NOT_NULL';

// =====================
// Workflow Definition
// =====================

export interface WorkflowDefinition {
  id: string;
  name: string;
  description?: string;
  type: WorkflowType;
  version: number;
  isActive: boolean;
  companyId: string;
  
  // Workflow structure
  steps: WorkflowStep[];
  
  // Conditions to trigger this workflow
  triggerConditions?: WorkflowCondition[];
  
  // Settings
  settings: WorkflowSettings;
  
  // Metadata
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkflowStep {
  id: string;
  name: string;
  order: number;
  
  // Approvers for this step
  approvers: ApproverConfig[];
  
  // How many approvals needed (for parallel approval)
  approvalMode: 'ANY' | 'ALL' | 'MAJORITY' | 'COUNT';
  requiredApprovals?: number; // for COUNT mode
  
  // Conditions for this step
  conditions?: StepCondition[];
  
  // Actions available at this step
  allowedActions: ApprovalAction[];
  
  // Escalation settings
  escalation?: EscalationConfig;
  
  // Auto-approval rules
  autoApprovalRules?: AutoApprovalRule[];
  
  // Notifications
  notifications: NotificationConfig[];
  
  // SLA
  slaHours?: number;
  
  // Skip conditions (when to skip this step)
  skipConditions?: WorkflowCondition[];
}

export interface ApproverConfig {
  type: ApproverType;
  value?: string; // userId, roleId, or custom identifier
  level?: number; // for manager hierarchy
  fallback?: ApproverConfig; // fallback if primary not available
}

export interface StepCondition {
  field: string;
  operator: ConditionOperator;
  value: any;
  logic?: 'AND' | 'OR';
}

export interface WorkflowCondition {
  field: string;
  operator: ConditionOperator;
  value: any;
  logic?: 'AND' | 'OR';
}

export interface EscalationConfig {
  enabled: boolean;
  afterHours: number;
  escalateTo: ApproverConfig;
  maxEscalations: number;
  notifyOriginalApprover: boolean;
}

export interface AutoApprovalRule {
  condition: WorkflowCondition;
  action: 'APPROVE' | 'SKIP';
  reason: string;
}

export interface NotificationConfig {
  event: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'ESCALATED' | 'REMINDER' | 'EXPIRED';
  recipients: ('REQUESTER' | 'APPROVER' | 'NEXT_APPROVER' | 'HR' | 'MANAGER')[];
  channels: ('EMAIL' | 'IN_APP' | 'PUSH' | 'SMS')[];
  template?: string;
}

export interface WorkflowSettings {
  allowDelegation: boolean;
  allowWithdrawal: boolean;
  allowResubmission: boolean;
  parallelSteps: boolean;
  expirationDays?: number;
  reminderIntervalHours?: number;
  requireComments: boolean;
  requireAttachments: boolean;
  enableAuditLog: boolean;
}

// =====================
// Workflow Instance
// =====================

export interface WorkflowInstance {
  id: string;
  workflowDefinitionId: string;
  workflowType: WorkflowType;
  companyId: string;
  
  // Entity being approved
  entityType: string;
  entityId: string;
  entityData: Record<string, any>;
  
  // Status tracking
  status: WorkflowStatus;
  currentStepId: string;
  currentStepOrder: number;
  
  // Requester
  requesterId: string;
  requesterName: string;
  requesterDepartment: string;
  
  // Metadata
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  dueDate?: Date;
  notes?: string;
  
  // History
  approvalHistory: ApprovalRecord[];
  
  // Timestamps
  submittedAt: Date;
  completedAt?: Date;
  expiresAt?: Date;
  
  // Calculated fields
  pendingApprovers: PendingApprover[];
  completedSteps: string[];
}

export interface ApprovalRecord {
  id: string;
  stepId: string;
  stepName: string;
  approverId: string;
  approverName: string;
  approverRole: string;
  action: ApprovalAction;
  comments?: string;
  attachments?: string[];
  delegatedFrom?: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface PendingApprover {
  userId: string;
  userName: string;
  userEmail: string;
  stepId: string;
  stepName: string;
  assignedAt: Date;
  dueAt?: Date;
  reminderSent: boolean;
  escalationLevel: number;
}

// =====================
// Workflow Actions
// =====================

export interface ApprovalRequest {
  instanceId: string;
  action: ApprovalAction;
  comments?: string;
  attachments?: string[];
  delegateTo?: string;
  metadata?: Record<string, any>;
}

export interface WorkflowCreateRequest {
  workflowType: WorkflowType;
  entityType: string;
  entityId: string;
  entityData: Record<string, any>;
  requesterId: string;
  companyId: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  notes?: string;
  customWorkflowId?: string;
}

export interface WorkflowResult {
  success: boolean;
  instance?: WorkflowInstance;
  error?: string;
  nextStepApprovers?: PendingApprover[];
}

// =====================
// Events
// =====================

export interface WorkflowEvent {
  type: 
    | 'WORKFLOW_CREATED'
    | 'WORKFLOW_SUBMITTED'
    | 'STEP_STARTED'
    | 'STEP_COMPLETED'
    | 'APPROVAL_RECEIVED'
    | 'REJECTION_RECEIVED'
    | 'WORKFLOW_COMPLETED'
    | 'WORKFLOW_REJECTED'
    | 'WORKFLOW_CANCELLED'
    | 'WORKFLOW_EXPIRED'
    | 'WORKFLOW_ESCALATED'
    | 'REMINDER_SENT';
  instanceId: string;
  workflowType: WorkflowType;
  timestamp: Date;
  data: Record<string, any>;
}

// =====================
// Zod Schemas
// =====================

export const ApprovalRequestSchema = z.object({
  instanceId: z.string().uuid(),
  action: z.enum(['APPROVE', 'REJECT', 'REQUEST_INFO', 'DELEGATE', 'ESCALATE', 'HOLD', 'CANCEL']),
  comments: z.string().optional(),
  attachments: z.array(z.string()).optional(),
  delegateTo: z.string().uuid().optional(),
  metadata: z.record(z.any()).optional(),
});

export const WorkflowCreateRequestSchema = z.object({
  workflowType: z.enum([
    'LEAVE_REQUEST',
    'EXPENSE_CLAIM',
    'PAYROLL_APPROVAL',
    'SALARY_REVISION',
    'REIMBURSEMENT',
    'TRAVEL_REQUEST',
    'ASSET_REQUEST',
    'DOCUMENT_APPROVAL',
    'CUSTOM',
  ]),
  entityType: z.string(),
  entityId: z.string(),
  entityData: z.record(z.any()),
  requesterId: z.string().uuid(),
  companyId: z.string().uuid(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  notes: z.string().optional(),
  customWorkflowId: z.string().uuid().optional(),
});

// =====================
// Default Workflows
// =====================

export const DEFAULT_WORKFLOWS: Partial<WorkflowDefinition>[] = [
  {
    name: 'Standard Leave Approval',
    type: 'LEAVE_REQUEST',
    steps: [
      {
        id: 'manager-approval',
        name: 'Manager Approval',
        order: 1,
        approvers: [{ type: 'REPORTING_MANAGER' }],
        approvalMode: 'ANY',
        allowedActions: ['APPROVE', 'REJECT', 'REQUEST_INFO'],
        notifications: [
          { event: 'SUBMITTED', recipients: ['APPROVER'], channels: ['EMAIL', 'IN_APP'] },
          { event: 'REMINDER', recipients: ['APPROVER'], channels: ['EMAIL'] },
        ],
        slaHours: 48,
        escalation: {
          enabled: true,
          afterHours: 48,
          escalateTo: { type: 'SKIP_LEVEL_MANAGER' },
          maxEscalations: 2,
          notifyOriginalApprover: true,
        },
      },
    ],
    settings: {
      allowDelegation: true,
      allowWithdrawal: true,
      allowResubmission: true,
      parallelSteps: false,
      reminderIntervalHours: 24,
      requireComments: false,
      requireAttachments: false,
      enableAuditLog: true,
    },
  },
  {
    name: 'Expense Claim Approval',
    type: 'EXPENSE_CLAIM',
    steps: [
      {
        id: 'manager-approval',
        name: 'Manager Approval',
        order: 1,
        approvers: [{ type: 'REPORTING_MANAGER' }],
        approvalMode: 'ANY',
        allowedActions: ['APPROVE', 'REJECT', 'REQUEST_INFO'],
        conditions: [{ field: 'amount', operator: 'LESS_THAN', value: 5000 }],
        notifications: [
          { event: 'SUBMITTED', recipients: ['APPROVER'], channels: ['EMAIL', 'IN_APP'] },
        ],
        slaHours: 24,
      },
      {
        id: 'finance-approval',
        name: 'Finance Approval',
        order: 2,
        approvers: [{ type: 'FINANCE' }],
        approvalMode: 'ANY',
        allowedActions: ['APPROVE', 'REJECT', 'REQUEST_INFO'],
        skipConditions: [{ field: 'amount', operator: 'LESS_THAN', value: 1000 }],
        notifications: [
          { event: 'SUBMITTED', recipients: ['APPROVER'], channels: ['EMAIL', 'IN_APP'] },
        ],
        slaHours: 48,
      },
    ],
    settings: {
      allowDelegation: true,
      allowWithdrawal: true,
      allowResubmission: true,
      parallelSteps: false,
      requireComments: true,
      requireAttachments: true,
      enableAuditLog: true,
    },
  },
  {
    name: 'Payroll Approval',
    type: 'PAYROLL_APPROVAL',
    steps: [
      {
        id: 'hr-approval',
        name: 'HR Verification',
        order: 1,
        approvers: [{ type: 'HR' }],
        approvalMode: 'ANY',
        allowedActions: ['APPROVE', 'REJECT', 'REQUEST_INFO'],
        notifications: [
          { event: 'SUBMITTED', recipients: ['APPROVER'], channels: ['EMAIL', 'IN_APP'] },
        ],
        slaHours: 24,
      },
      {
        id: 'finance-approval',
        name: 'Finance Approval',
        order: 2,
        approvers: [{ type: 'FINANCE' }],
        approvalMode: 'ALL',
        allowedActions: ['APPROVE', 'REJECT'],
        notifications: [
          { event: 'SUBMITTED', recipients: ['APPROVER'], channels: ['EMAIL', 'IN_APP'] },
          { event: 'APPROVED', recipients: ['REQUESTER', 'HR'], channels: ['EMAIL', 'IN_APP'] },
        ],
        slaHours: 48,
      },
    ],
    settings: {
      allowDelegation: false,
      allowWithdrawal: false,
      allowResubmission: false,
      parallelSteps: false,
      requireComments: true,
      requireAttachments: true,
      enableAuditLog: true,
    },
  },
];
