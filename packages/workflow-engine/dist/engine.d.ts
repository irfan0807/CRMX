/**
 * Workflow Engine Core
 * Handles workflow creation, progression, and completion
 */
import { EventEmitter } from 'eventemitter3';
import { WorkflowDefinition, WorkflowInstance, ApprovalRequest, WorkflowCreateRequest, WorkflowResult, WorkflowEvent } from './types';
import { ApproverResolverDependencies } from './resolver';
export interface WorkflowEngineDependencies extends ApproverResolverDependencies {
    saveWorkflowInstance: (instance: WorkflowInstance) => Promise<void>;
    getWorkflowInstance: (instanceId: string) => Promise<WorkflowInstance | null>;
    getWorkflowDefinition: (definitionId: string) => Promise<WorkflowDefinition | null>;
    getWorkflowDefinitionByType: (type: string, companyId: string) => Promise<WorkflowDefinition | null>;
    onWorkflowApproved?: (instance: WorkflowInstance) => Promise<void>;
    onWorkflowRejected?: (instance: WorkflowInstance) => Promise<void>;
    sendNotification?: (userId: string, channel: string, template: string, data: Record<string, any>) => Promise<void>;
}
export interface WorkflowEngineOptions {
    autoSave?: boolean;
    enableEvents?: boolean;
    enableNotifications?: boolean;
}
export declare class WorkflowEngine extends EventEmitter<Record<string, WorkflowEvent>> {
    private deps;
    private resolver;
    private options;
    constructor(deps: WorkflowEngineDependencies, options?: WorkflowEngineOptions);
    /**
     * Create and start a new workflow instance
     */
    createWorkflow(request: WorkflowCreateRequest): Promise<WorkflowResult>;
    /**
     * Process an approval action
     */
    processApproval(approverId: string, request: ApprovalRequest): Promise<WorkflowResult>;
    /**
     * Handle approval action
     */
    private handleApproval;
    /**
     * Handle rejection action
     */
    private handleRejection;
    /**
     * Handle delegation
     */
    private handleDelegation;
    /**
     * Handle information request
     */
    private handleInfoRequest;
    /**
     * Handle hold
     */
    private handleHold;
    /**
     * Handle cancellation
     */
    private handleCancellation;
    /**
     * Handle escalation
     */
    private handleEscalation;
    /**
     * Check if step is complete based on approval mode
     */
    private isStepComplete;
    /**
     * Find first applicable step
     */
    private findFirstApplicableStep;
    /**
     * Find next applicable step
     */
    private findNextStep;
    /**
     * Send notifications for step
     */
    private sendStepNotifications;
    /**
     * Emit workflow event
     */
    private emitEvent;
    /**
     * Get workflow instance by ID
     */
    getWorkflow(instanceId: string): Promise<WorkflowInstance | null>;
    /**
     * Withdraw a workflow (by requester)
     */
    withdrawWorkflow(instanceId: string, requesterId: string): Promise<WorkflowResult>;
}
export default WorkflowEngine;
