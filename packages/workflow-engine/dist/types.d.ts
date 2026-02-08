/**
 * Workflow Engine Types and Interfaces
 */
import { z } from 'zod';
export type WorkflowStatus = 'DRAFT' | 'PENDING' | 'IN_PROGRESS' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED' | 'ON_HOLD';
export type ApprovalAction = 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'DELEGATE' | 'ESCALATE' | 'HOLD' | 'CANCEL';
export type ApproverType = 'USER' | 'ROLE' | 'DEPARTMENT_HEAD' | 'REPORTING_MANAGER' | 'SKIP_LEVEL_MANAGER' | 'HR' | 'FINANCE' | 'CUSTOM';
export type WorkflowType = 'LEAVE_REQUEST' | 'EXPENSE_CLAIM' | 'PAYROLL_APPROVAL' | 'SALARY_REVISION' | 'REIMBURSEMENT' | 'TRAVEL_REQUEST' | 'ASSET_REQUEST' | 'DOCUMENT_APPROVAL' | 'CUSTOM';
export type ConditionOperator = 'EQUALS' | 'NOT_EQUALS' | 'GREATER_THAN' | 'LESS_THAN' | 'GREATER_OR_EQUAL' | 'LESS_OR_EQUAL' | 'IN' | 'NOT_IN' | 'CONTAINS' | 'NOT_CONTAINS' | 'STARTS_WITH' | 'ENDS_WITH' | 'BETWEEN' | 'IS_NULL' | 'IS_NOT_NULL';
export interface WorkflowDefinition {
    id: string;
    name: string;
    description?: string;
    type: WorkflowType;
    version: number;
    isActive: boolean;
    companyId: string;
    steps: WorkflowStep[];
    triggerConditions?: WorkflowCondition[];
    settings: WorkflowSettings;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
}
export interface WorkflowStep {
    id: string;
    name: string;
    order: number;
    approvers: ApproverConfig[];
    approvalMode: 'ANY' | 'ALL' | 'MAJORITY' | 'COUNT';
    requiredApprovals?: number;
    conditions?: StepCondition[];
    allowedActions: ApprovalAction[];
    escalation?: EscalationConfig;
    autoApprovalRules?: AutoApprovalRule[];
    notifications: NotificationConfig[];
    slaHours?: number;
    skipConditions?: WorkflowCondition[];
}
export interface ApproverConfig {
    type: ApproverType;
    value?: string;
    level?: number;
    fallback?: ApproverConfig;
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
export interface WorkflowInstance {
    id: string;
    workflowDefinitionId: string;
    workflowType: WorkflowType;
    companyId: string;
    entityType: string;
    entityId: string;
    entityData: Record<string, any>;
    status: WorkflowStatus;
    currentStepId: string;
    currentStepOrder: number;
    requesterId: string;
    requesterName: string;
    requesterDepartment: string;
    priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
    dueDate?: Date;
    notes?: string;
    approvalHistory: ApprovalRecord[];
    submittedAt: Date;
    completedAt?: Date;
    expiresAt?: Date;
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
export interface WorkflowEvent {
    type: 'WORKFLOW_CREATED' | 'WORKFLOW_SUBMITTED' | 'STEP_STARTED' | 'STEP_COMPLETED' | 'APPROVAL_RECEIVED' | 'REJECTION_RECEIVED' | 'WORKFLOW_COMPLETED' | 'WORKFLOW_REJECTED' | 'WORKFLOW_CANCELLED' | 'WORKFLOW_EXPIRED' | 'WORKFLOW_ESCALATED' | 'REMINDER_SENT';
    instanceId: string;
    workflowType: WorkflowType;
    timestamp: Date;
    data: Record<string, any>;
}
export declare const ApprovalRequestSchema: z.ZodObject<{
    instanceId: z.ZodString;
    action: z.ZodEnum<["APPROVE", "REJECT", "REQUEST_INFO", "DELEGATE", "ESCALATE", "HOLD", "CANCEL"]>;
    comments: z.ZodOptional<z.ZodString>;
    attachments: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
    delegateTo: z.ZodOptional<z.ZodString>;
    metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodAny>>;
}, "strip", z.ZodTypeAny, {
    instanceId: string;
    action: "APPROVE" | "REJECT" | "REQUEST_INFO" | "DELEGATE" | "ESCALATE" | "HOLD" | "CANCEL";
    comments?: string | undefined;
    attachments?: string[] | undefined;
    delegateTo?: string | undefined;
    metadata?: Record<string, any> | undefined;
}, {
    instanceId: string;
    action: "APPROVE" | "REJECT" | "REQUEST_INFO" | "DELEGATE" | "ESCALATE" | "HOLD" | "CANCEL";
    comments?: string | undefined;
    attachments?: string[] | undefined;
    delegateTo?: string | undefined;
    metadata?: Record<string, any> | undefined;
}>;
export declare const WorkflowCreateRequestSchema: z.ZodObject<{
    workflowType: z.ZodEnum<["LEAVE_REQUEST", "EXPENSE_CLAIM", "PAYROLL_APPROVAL", "SALARY_REVISION", "REIMBURSEMENT", "TRAVEL_REQUEST", "ASSET_REQUEST", "DOCUMENT_APPROVAL", "CUSTOM"]>;
    entityType: z.ZodString;
    entityId: z.ZodString;
    entityData: z.ZodRecord<z.ZodString, z.ZodAny>;
    requesterId: z.ZodString;
    companyId: z.ZodString;
    priority: z.ZodOptional<z.ZodEnum<["LOW", "MEDIUM", "HIGH", "URGENT"]>>;
    notes: z.ZodOptional<z.ZodString>;
    customWorkflowId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    workflowType: "CUSTOM" | "LEAVE_REQUEST" | "EXPENSE_CLAIM" | "PAYROLL_APPROVAL" | "SALARY_REVISION" | "REIMBURSEMENT" | "TRAVEL_REQUEST" | "ASSET_REQUEST" | "DOCUMENT_APPROVAL";
    entityType: string;
    entityId: string;
    entityData: Record<string, any>;
    requesterId: string;
    companyId: string;
    priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT" | undefined;
    notes?: string | undefined;
    customWorkflowId?: string | undefined;
}, {
    workflowType: "CUSTOM" | "LEAVE_REQUEST" | "EXPENSE_CLAIM" | "PAYROLL_APPROVAL" | "SALARY_REVISION" | "REIMBURSEMENT" | "TRAVEL_REQUEST" | "ASSET_REQUEST" | "DOCUMENT_APPROVAL";
    entityType: string;
    entityId: string;
    entityData: Record<string, any>;
    requesterId: string;
    companyId: string;
    priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT" | undefined;
    notes?: string | undefined;
    customWorkflowId?: string | undefined;
}>;
export declare const DEFAULT_WORKFLOWS: Partial<WorkflowDefinition>[];
