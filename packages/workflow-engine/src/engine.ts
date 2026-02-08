/**
 * Workflow Engine Core
 * Handles workflow creation, progression, and completion
 */

import { v4 as uuidv4 } from 'uuid';
import { EventEmitter } from 'eventemitter3';
import {
  WorkflowDefinition,
  WorkflowInstance,
  WorkflowStep,
  WorkflowStatus,
  ApprovalAction,
  ApprovalRecord,
  ApprovalRequest,
  WorkflowCreateRequest,
  WorkflowResult,
  WorkflowEvent,
  PendingApprover,
} from './types';
import { ConditionEvaluator } from './evaluator';
import { ApproverResolver, ApproverResolverDependencies, OrganizationContext } from './resolver';

export interface WorkflowEngineDependencies extends ApproverResolverDependencies {
  // Persistence
  saveWorkflowInstance: (instance: WorkflowInstance) => Promise<void>;
  getWorkflowInstance: (instanceId: string) => Promise<WorkflowInstance | null>;
  getWorkflowDefinition: (definitionId: string) => Promise<WorkflowDefinition | null>;
  getWorkflowDefinitionByType: (type: string, companyId: string) => Promise<WorkflowDefinition | null>;
  
  // Entity operations
  onWorkflowApproved?: (instance: WorkflowInstance) => Promise<void>;
  onWorkflowRejected?: (instance: WorkflowInstance) => Promise<void>;
  
  // Notifications
  sendNotification?: (
    userId: string,
    channel: string,
    template: string,
    data: Record<string, any>
  ) => Promise<void>;
}

export interface WorkflowEngineOptions {
  autoSave?: boolean;
  enableEvents?: boolean;
  enableNotifications?: boolean;
}

export class WorkflowEngine extends EventEmitter<Record<string, WorkflowEvent>> {
  private resolver: ApproverResolver;
  private options: WorkflowEngineOptions;

  constructor(
    private deps: WorkflowEngineDependencies,
    options?: WorkflowEngineOptions
  ) {
    super();
    this.resolver = new ApproverResolver(deps);
    this.options = {
      autoSave: true,
      enableEvents: true,
      enableNotifications: true,
      ...options,
    };
  }

  /**
   * Create and start a new workflow instance
   */
  async createWorkflow(request: WorkflowCreateRequest): Promise<WorkflowResult> {
    try {
      // Get workflow definition
      let definition: WorkflowDefinition | null = null;
      
      if (request.customWorkflowId) {
        definition = await this.deps.getWorkflowDefinition(request.customWorkflowId);
      } else {
        definition = await this.deps.getWorkflowDefinitionByType(
          request.workflowType,
          request.companyId
        );
      }

      if (!definition) {
        return { success: false, error: 'Workflow definition not found' };
      }

      if (!definition.isActive) {
        return { success: false, error: 'Workflow is not active' };
      }

      // Check trigger conditions
      if (definition.triggerConditions && definition.triggerConditions.length > 0) {
        const shouldTrigger = ConditionEvaluator.evaluateConditions(
          definition.triggerConditions,
          request.entityData
        );
        if (!shouldTrigger) {
          return { success: false, error: 'Workflow trigger conditions not met' };
        }
      }

      // Get requester info
      const requester = await this.deps.getUserById(request.requesterId);
      if (!requester) {
        return { success: false, error: 'Requester not found' };
      }

      // Find the first applicable step
      const firstStep = await this.findFirstApplicableStep(definition.steps, request.entityData);
      if (!firstStep) {
        return { success: false, error: 'No applicable workflow steps found' };
      }

      // Create workflow instance
      const instance: WorkflowInstance = {
        id: uuidv4(),
        workflowDefinitionId: definition.id,
        workflowType: request.workflowType,
        companyId: request.companyId,
        entityType: request.entityType,
        entityId: request.entityId,
        entityData: request.entityData,
        status: 'PENDING',
        currentStepId: firstStep.id,
        currentStepOrder: firstStep.order,
        requesterId: request.requesterId,
        requesterName: requester.name,
        requesterDepartment: requester.departmentId || 'Unknown',
        priority: request.priority || 'MEDIUM',
        notes: request.notes,
        approvalHistory: [],
        submittedAt: new Date(),
        pendingApprovers: [],
        completedSteps: [],
      };

      // Set expiration
      if (definition.settings.expirationDays) {
        instance.expiresAt = new Date(
          Date.now() + definition.settings.expirationDays * 24 * 60 * 60 * 1000
        );
      }

      // Resolve approvers for first step
      const context: OrganizationContext = {
        companyId: request.companyId,
        requesterId: request.requesterId,
        requesterDepartmentId: requester.departmentId,
      };

      instance.pendingApprovers = await this.resolver.resolveStepApprovers(firstStep, context);

      if (instance.pendingApprovers.length === 0) {
        return { success: false, error: 'No approvers found for workflow step' };
      }

      // Save instance
      if (this.options.autoSave) {
        await this.deps.saveWorkflowInstance(instance);
      }

      // Emit event
      this.emitEvent('WORKFLOW_CREATED', instance, { step: firstStep });

      // Send notifications
      await this.sendStepNotifications(instance, firstStep, 'SUBMITTED', context);

      return {
        success: true,
        instance,
        nextStepApprovers: instance.pendingApprovers,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process an approval action
   */
  async processApproval(
    approverId: string,
    request: ApprovalRequest
  ): Promise<WorkflowResult> {
    try {
      // Get workflow instance
      const instance = await this.deps.getWorkflowInstance(request.instanceId);
      if (!instance) {
        return { success: false, error: 'Workflow instance not found' };
      }

      // Validate status
      if (!['PENDING', 'IN_PROGRESS'].includes(instance.status)) {
        return { success: false, error: `Cannot process workflow in ${instance.status} status` };
      }

      // Check if user is a pending approver
      const approverRecord = instance.pendingApprovers.find(a => a.userId === approverId);
      if (!approverRecord) {
        return { success: false, error: 'User is not authorized to approve this step' };
      }

      // Get workflow definition
      const definition = await this.deps.getWorkflowDefinition(instance.workflowDefinitionId);
      if (!definition) {
        return { success: false, error: 'Workflow definition not found' };
      }

      // Get current step
      const currentStep = definition.steps.find(s => s.id === instance.currentStepId);
      if (!currentStep) {
        return { success: false, error: 'Current step not found' };
      }

      // Validate action is allowed
      if (!currentStep.allowedActions.includes(request.action)) {
        return { success: false, error: `Action ${request.action} is not allowed for this step` };
      }

      // Get approver info
      const approver = await this.deps.getUserById(approverId);
      if (!approver) {
        return { success: false, error: 'Approver not found' };
      }

      // Create approval record
      const approvalRecord: ApprovalRecord = {
        id: uuidv4(),
        stepId: currentStep.id,
        stepName: currentStep.name,
        approverId: approverId,
        approverName: approver.name,
        approverRole: approver.role || 'Unknown',
        action: request.action,
        comments: request.comments,
        attachments: request.attachments,
        delegatedFrom: request.metadata?.delegatedFrom,
        timestamp: new Date(),
        metadata: request.metadata,
      };

      instance.approvalHistory.push(approvalRecord);

      // Process action
      const context: OrganizationContext = {
        companyId: instance.companyId,
        requesterId: instance.requesterId,
        requesterDepartmentId: instance.requesterDepartment,
      };

      switch (request.action) {
        case 'APPROVE':
          return this.handleApproval(instance, definition, currentStep, approvalRecord, context);

        case 'REJECT':
          return this.handleRejection(instance, definition, currentStep, approvalRecord, context);

        case 'DELEGATE':
          return this.handleDelegation(instance, currentStep, approverId, request, context);

        case 'REQUEST_INFO':
          return this.handleInfoRequest(instance, currentStep, approvalRecord, context);

        case 'HOLD':
          return this.handleHold(instance, approvalRecord);

        case 'CANCEL':
          return this.handleCancellation(instance, approvalRecord);

        case 'ESCALATE':
          return this.handleEscalation(instance, definition, currentStep, approverId, context);

        default:
          return { success: false, error: 'Unknown action' };
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Handle approval action
   */
  private async handleApproval(
    instance: WorkflowInstance,
    definition: WorkflowDefinition,
    currentStep: WorkflowStep,
    record: ApprovalRecord,
    context: OrganizationContext
  ): Promise<WorkflowResult> {
    // Remove approver from pending
    instance.pendingApprovers = instance.pendingApprovers.filter(
      a => a.userId !== record.approverId
    );

    // Check if step is complete based on approval mode
    const stepComplete = this.isStepComplete(instance, currentStep);

    if (stepComplete) {
      // Mark step as completed
      instance.completedSteps.push(currentStep.id);
      
      // Find next step
      const nextStep = await this.findNextStep(definition, instance, context);

      if (nextStep) {
        // Move to next step
        instance.currentStepId = nextStep.id;
        instance.currentStepOrder = nextStep.order;
        instance.status = 'IN_PROGRESS';
        instance.pendingApprovers = await this.resolver.resolveStepApprovers(nextStep, context);

        if (this.options.autoSave) {
          await this.deps.saveWorkflowInstance(instance);
        }

        this.emitEvent('STEP_COMPLETED', instance, { step: currentStep });
        this.emitEvent('STEP_STARTED', instance, { step: nextStep });
        await this.sendStepNotifications(instance, nextStep, 'SUBMITTED', context);

        return { success: true, instance, nextStepApprovers: instance.pendingApprovers };
      } else {
        // Workflow complete
        instance.status = 'APPROVED';
        instance.completedAt = new Date();
        instance.pendingApprovers = [];

        if (this.options.autoSave) {
          await this.deps.saveWorkflowInstance(instance);
        }

        this.emitEvent('WORKFLOW_COMPLETED', instance, {});
        await this.sendStepNotifications(instance, currentStep, 'APPROVED', context);

        // Call completion handler
        if (this.deps.onWorkflowApproved) {
          await this.deps.onWorkflowApproved(instance);
        }

        return { success: true, instance };
      }
    } else {
      // Step still pending other approvals
      if (this.options.autoSave) {
        await this.deps.saveWorkflowInstance(instance);
      }

      this.emitEvent('APPROVAL_RECEIVED', instance, { record });

      return { success: true, instance, nextStepApprovers: instance.pendingApprovers };
    }
  }

  /**
   * Handle rejection action
   */
  private async handleRejection(
    instance: WorkflowInstance,
    definition: WorkflowDefinition,
    currentStep: WorkflowStep,
    record: ApprovalRecord,
    context: OrganizationContext
  ): Promise<WorkflowResult> {
    instance.status = 'REJECTED';
    instance.completedAt = new Date();
    instance.pendingApprovers = [];

    if (this.options.autoSave) {
      await this.deps.saveWorkflowInstance(instance);
    }

    this.emitEvent('WORKFLOW_REJECTED', instance, { record });
    await this.sendStepNotifications(instance, currentStep, 'REJECTED', context);

    // Call rejection handler
    if (this.deps.onWorkflowRejected) {
      await this.deps.onWorkflowRejected(instance);
    }

    return { success: true, instance };
  }

  /**
   * Handle delegation
   */
  private async handleDelegation(
    instance: WorkflowInstance,
    currentStep: WorkflowStep,
    currentApproverId: string,
    request: ApprovalRequest,
    context: OrganizationContext
  ): Promise<WorkflowResult> {
    if (!request.delegateTo) {
      return { success: false, error: 'Delegate target not specified' };
    }

    const delegatee = await this.deps.getUserById(request.delegateTo);
    if (!delegatee) {
      return { success: false, error: 'Delegatee not found' };
    }

    // Remove current approver and add delegatee
    instance.pendingApprovers = instance.pendingApprovers.filter(
      a => a.userId !== currentApproverId
    );

    instance.pendingApprovers.push({
      userId: delegatee.id,
      userName: delegatee.name,
      userEmail: delegatee.email,
      stepId: currentStep.id,
      stepName: currentStep.name,
      assignedAt: new Date(),
      dueAt: currentStep.slaHours ? new Date(Date.now() + currentStep.slaHours * 60 * 60 * 1000) : undefined,
      reminderSent: false,
      escalationLevel: 0,
    });

    if (this.options.autoSave) {
      await this.deps.saveWorkflowInstance(instance);
    }

    return { success: true, instance, nextStepApprovers: instance.pendingApprovers };
  }

  /**
   * Handle information request
   */
  private async handleInfoRequest(
    instance: WorkflowInstance,
    currentStep: WorkflowStep,
    record: ApprovalRecord,
    context: OrganizationContext
  ): Promise<WorkflowResult> {
    instance.status = 'ON_HOLD';

    if (this.options.autoSave) {
      await this.deps.saveWorkflowInstance(instance);
    }

    // Notify requester
    await this.sendStepNotifications(instance, currentStep, 'REMINDER', context);

    return { success: true, instance };
  }

  /**
   * Handle hold
   */
  private async handleHold(
    instance: WorkflowInstance,
    record: ApprovalRecord
  ): Promise<WorkflowResult> {
    instance.status = 'ON_HOLD';

    if (this.options.autoSave) {
      await this.deps.saveWorkflowInstance(instance);
    }

    return { success: true, instance };
  }

  /**
   * Handle cancellation
   */
  private async handleCancellation(
    instance: WorkflowInstance,
    record: ApprovalRecord
  ): Promise<WorkflowResult> {
    instance.status = 'CANCELLED';
    instance.completedAt = new Date();
    instance.pendingApprovers = [];

    if (this.options.autoSave) {
      await this.deps.saveWorkflowInstance(instance);
    }

    this.emitEvent('WORKFLOW_CANCELLED', instance, { record });

    return { success: true, instance };
  }

  /**
   * Handle escalation
   */
  private async handleEscalation(
    instance: WorkflowInstance,
    definition: WorkflowDefinition,
    currentStep: WorkflowStep,
    currentApproverId: string,
    context: OrganizationContext
  ): Promise<WorkflowResult> {
    if (!currentStep.escalation?.enabled) {
      return { success: false, error: 'Escalation not enabled for this step' };
    }

    const currentApprover = instance.pendingApprovers.find(a => a.userId === currentApproverId);
    if (!currentApprover) {
      return { success: false, error: 'Approver not found' };
    }

    if (currentApprover.escalationLevel >= (currentStep.escalation.maxEscalations || 1)) {
      return { success: false, error: 'Maximum escalation level reached' };
    }

    // Resolve escalation approver
    const escalationApprover = await this.resolver.resolveEscalationApprover(
      currentStep.escalation.escalateTo,
      context,
      currentApprover.escalationLevel + 1
    );

    if (!escalationApprover) {
      return { success: false, error: 'No escalation approver found' };
    }

    // Add new approver
    instance.pendingApprovers.push({
      userId: escalationApprover.id,
      userName: escalationApprover.name,
      userEmail: escalationApprover.email,
      stepId: currentStep.id,
      stepName: currentStep.name,
      assignedAt: new Date(),
      dueAt: currentStep.slaHours ? new Date(Date.now() + currentStep.slaHours * 60 * 60 * 1000) : undefined,
      reminderSent: false,
      escalationLevel: currentApprover.escalationLevel + 1,
    });

    if (this.options.autoSave) {
      await this.deps.saveWorkflowInstance(instance);
    }

    this.emitEvent('WORKFLOW_ESCALATED', instance, { escalateTo: escalationApprover });
    await this.sendStepNotifications(instance, currentStep, 'ESCALATED', context);

    return { success: true, instance, nextStepApprovers: instance.pendingApprovers };
  }

  /**
   * Check if step is complete based on approval mode
   */
  private isStepComplete(instance: WorkflowInstance, step: WorkflowStep): boolean {
    const approvals = instance.approvalHistory.filter(
      h => h.stepId === step.id && h.action === 'APPROVE'
    );

    switch (step.approvalMode) {
      case 'ANY':
        return approvals.length >= 1;

      case 'ALL':
        return instance.pendingApprovers.length === 0;

      case 'MAJORITY':
        const totalApprovers = approvals.length + instance.pendingApprovers.filter(
          a => a.stepId === step.id
        ).length;
        return approvals.length > totalApprovers / 2;

      case 'COUNT':
        return approvals.length >= (step.requiredApprovals || 1);

      default:
        return false;
    }
  }

  /**
   * Find first applicable step
   */
  private async findFirstApplicableStep(
    steps: WorkflowStep[],
    entityData: Record<string, any>
  ): Promise<WorkflowStep | null> {
    const sortedSteps = [...steps].sort((a, b) => a.order - b.order);

    for (const step of sortedSteps) {
      // Check skip conditions
      if (step.skipConditions && step.skipConditions.length > 0) {
        const shouldSkip = ConditionEvaluator.evaluateConditions(step.skipConditions, entityData);
        if (shouldSkip) continue;
      }

      // Check step conditions
      if (step.conditions && step.conditions.length > 0) {
        const meetsConditions = ConditionEvaluator.evaluateConditions(step.conditions, entityData);
        if (!meetsConditions) continue;
      }

      return step;
    }

    return null;
  }

  /**
   * Find next applicable step
   */
  private async findNextStep(
    definition: WorkflowDefinition,
    instance: WorkflowInstance,
    context: OrganizationContext
  ): Promise<WorkflowStep | null> {
    const remainingSteps = definition.steps
      .filter(s => !instance.completedSteps.includes(s.id))
      .sort((a, b) => a.order - b.order);

    for (const step of remainingSteps) {
      // Check skip conditions
      if (step.skipConditions && step.skipConditions.length > 0) {
        const shouldSkip = ConditionEvaluator.evaluateConditions(step.skipConditions, instance.entityData);
        if (shouldSkip) continue;
      }

      // Check step conditions
      if (step.conditions && step.conditions.length > 0) {
        const meetsConditions = ConditionEvaluator.evaluateConditions(step.conditions, instance.entityData);
        if (!meetsConditions) continue;
      }

      // Check auto-approval rules
      if (step.autoApprovalRules && step.autoApprovalRules.length > 0) {
        for (const rule of step.autoApprovalRules) {
          const matches = ConditionEvaluator.evaluateCondition(rule.condition, instance.entityData);
          if (matches) {
            if (rule.action === 'SKIP') {
              instance.completedSteps.push(step.id);
              continue;
            }
            // Auto-approve would be handled here
          }
        }
      }

      return step;
    }

    return null;
  }

  /**
   * Send notifications for step
   */
  private async sendStepNotifications(
    instance: WorkflowInstance,
    step: WorkflowStep,
    event: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'ESCALATED' | 'REMINDER' | 'EXPIRED',
    context: OrganizationContext
  ): Promise<void> {
    if (!this.options.enableNotifications || !this.deps.sendNotification) return;

    const notification = step.notifications.find(n => n.event === event);
    if (!notification) return;

    const notificationData = {
      instanceId: instance.id,
      workflowType: instance.workflowType,
      entityType: instance.entityType,
      requesterName: instance.requesterName,
      stepName: step.name,
      event,
    };

    for (const recipient of notification.recipients) {
      let userIds: string[] = [];

      switch (recipient) {
        case 'REQUESTER':
          userIds = [instance.requesterId];
          break;
        case 'APPROVER':
          userIds = instance.pendingApprovers.map(a => a.userId);
          break;
        case 'NEXT_APPROVER':
          userIds = instance.pendingApprovers.map(a => a.userId);
          break;
        case 'HR':
          const hrUsers = await this.deps.getHRUsers(instance.companyId);
          userIds = hrUsers.map(u => u.id);
          break;
        case 'MANAGER':
          const manager = await this.deps.getManager(instance.requesterId, 1);
          if (manager) userIds = [manager.id];
          break;
      }

      for (const userId of userIds) {
        for (const channel of notification.channels) {
          await this.deps.sendNotification(
            userId,
            channel,
            notification.template || `workflow_${event.toLowerCase()}`,
            notificationData
          );
        }
      }
    }
  }

  /**
   * Emit workflow event
   */
  private emitEvent(
    type: WorkflowEvent['type'],
    instance: WorkflowInstance,
    data: Record<string, any>
  ): void {
    if (!this.options.enableEvents) return;

    const event: WorkflowEvent = {
      type,
      instanceId: instance.id,
      workflowType: instance.workflowType,
      timestamp: new Date(),
      data,
    };

    this.emit(type, event);
  }

  /**
   * Get workflow instance by ID
   */
  async getWorkflow(instanceId: string): Promise<WorkflowInstance | null> {
    return this.deps.getWorkflowInstance(instanceId);
  }

  /**
   * Withdraw a workflow (by requester)
   */
  async withdrawWorkflow(instanceId: string, requesterId: string): Promise<WorkflowResult> {
    const instance = await this.deps.getWorkflowInstance(instanceId);
    if (!instance) {
      return { success: false, error: 'Workflow instance not found' };
    }

    if (instance.requesterId !== requesterId) {
      return { success: false, error: 'Only the requester can withdraw this workflow' };
    }

    if (!['PENDING', 'IN_PROGRESS', 'ON_HOLD'].includes(instance.status)) {
      return { success: false, error: 'Workflow cannot be withdrawn in current status' };
    }

    instance.status = 'CANCELLED';
    instance.completedAt = new Date();
    instance.pendingApprovers = [];

    instance.approvalHistory.push({
      id: uuidv4(),
      stepId: instance.currentStepId,
      stepName: 'Withdrawal',
      approverId: requesterId,
      approverName: instance.requesterName,
      approverRole: 'Requester',
      action: 'CANCEL',
      comments: 'Withdrawn by requester',
      timestamp: new Date(),
    });

    if (this.options.autoSave) {
      await this.deps.saveWorkflowInstance(instance);
    }

    this.emitEvent('WORKFLOW_CANCELLED', instance, { withdrawnBy: requesterId });

    return { success: true, instance };
  }
}

export default WorkflowEngine;
