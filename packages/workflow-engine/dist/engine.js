"use strict";
/**
 * Workflow Engine Core
 * Handles workflow creation, progression, and completion
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.WorkflowEngine = void 0;
const uuid_1 = require("uuid");
const eventemitter3_1 = require("eventemitter3");
const evaluator_1 = require("./evaluator");
const resolver_1 = require("./resolver");
class WorkflowEngine extends eventemitter3_1.EventEmitter {
    constructor(deps, options) {
        super();
        this.deps = deps;
        this.resolver = new resolver_1.ApproverResolver(deps);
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
    async createWorkflow(request) {
        try {
            // Get workflow definition
            let definition = null;
            if (request.customWorkflowId) {
                definition = await this.deps.getWorkflowDefinition(request.customWorkflowId);
            }
            else {
                definition = await this.deps.getWorkflowDefinitionByType(request.workflowType, request.companyId);
            }
            if (!definition) {
                return { success: false, error: 'Workflow definition not found' };
            }
            if (!definition.isActive) {
                return { success: false, error: 'Workflow is not active' };
            }
            // Check trigger conditions
            if (definition.triggerConditions && definition.triggerConditions.length > 0) {
                const shouldTrigger = evaluator_1.ConditionEvaluator.evaluateConditions(definition.triggerConditions, request.entityData);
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
            const instance = {
                id: (0, uuid_1.v4)(),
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
                instance.expiresAt = new Date(Date.now() + definition.settings.expirationDays * 24 * 60 * 60 * 1000);
            }
            // Resolve approvers for first step
            const context = {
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
        }
        catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }
    /**
     * Process an approval action
     */
    async processApproval(approverId, request) {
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
            const approvalRecord = {
                id: (0, uuid_1.v4)(),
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
            const context = {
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
        }
        catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }
    /**
     * Handle approval action
     */
    async handleApproval(instance, definition, currentStep, record, context) {
        // Remove approver from pending
        instance.pendingApprovers = instance.pendingApprovers.filter(a => a.userId !== record.approverId);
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
            }
            else {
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
        }
        else {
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
    async handleRejection(instance, definition, currentStep, record, context) {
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
    async handleDelegation(instance, currentStep, currentApproverId, request, context) {
        if (!request.delegateTo) {
            return { success: false, error: 'Delegate target not specified' };
        }
        const delegatee = await this.deps.getUserById(request.delegateTo);
        if (!delegatee) {
            return { success: false, error: 'Delegatee not found' };
        }
        // Remove current approver and add delegatee
        instance.pendingApprovers = instance.pendingApprovers.filter(a => a.userId !== currentApproverId);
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
    async handleInfoRequest(instance, currentStep, record, context) {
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
    async handleHold(instance, record) {
        instance.status = 'ON_HOLD';
        if (this.options.autoSave) {
            await this.deps.saveWorkflowInstance(instance);
        }
        return { success: true, instance };
    }
    /**
     * Handle cancellation
     */
    async handleCancellation(instance, record) {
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
    async handleEscalation(instance, definition, currentStep, currentApproverId, context) {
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
        const escalationApprover = await this.resolver.resolveEscalationApprover(currentStep.escalation.escalateTo, context, currentApprover.escalationLevel + 1);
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
    isStepComplete(instance, step) {
        const approvals = instance.approvalHistory.filter(h => h.stepId === step.id && h.action === 'APPROVE');
        switch (step.approvalMode) {
            case 'ANY':
                return approvals.length >= 1;
            case 'ALL':
                return instance.pendingApprovers.length === 0;
            case 'MAJORITY':
                const totalApprovers = approvals.length + instance.pendingApprovers.filter(a => a.stepId === step.id).length;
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
    async findFirstApplicableStep(steps, entityData) {
        const sortedSteps = [...steps].sort((a, b) => a.order - b.order);
        for (const step of sortedSteps) {
            // Check skip conditions
            if (step.skipConditions && step.skipConditions.length > 0) {
                const shouldSkip = evaluator_1.ConditionEvaluator.evaluateConditions(step.skipConditions, entityData);
                if (shouldSkip)
                    continue;
            }
            // Check step conditions
            if (step.conditions && step.conditions.length > 0) {
                const meetsConditions = evaluator_1.ConditionEvaluator.evaluateConditions(step.conditions, entityData);
                if (!meetsConditions)
                    continue;
            }
            return step;
        }
        return null;
    }
    /**
     * Find next applicable step
     */
    async findNextStep(definition, instance, context) {
        const remainingSteps = definition.steps
            .filter(s => !instance.completedSteps.includes(s.id))
            .sort((a, b) => a.order - b.order);
        for (const step of remainingSteps) {
            // Check skip conditions
            if (step.skipConditions && step.skipConditions.length > 0) {
                const shouldSkip = evaluator_1.ConditionEvaluator.evaluateConditions(step.skipConditions, instance.entityData);
                if (shouldSkip)
                    continue;
            }
            // Check step conditions
            if (step.conditions && step.conditions.length > 0) {
                const meetsConditions = evaluator_1.ConditionEvaluator.evaluateConditions(step.conditions, instance.entityData);
                if (!meetsConditions)
                    continue;
            }
            // Check auto-approval rules
            if (step.autoApprovalRules && step.autoApprovalRules.length > 0) {
                for (const rule of step.autoApprovalRules) {
                    const matches = evaluator_1.ConditionEvaluator.evaluateCondition(rule.condition, instance.entityData);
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
    async sendStepNotifications(instance, step, event, context) {
        if (!this.options.enableNotifications || !this.deps.sendNotification)
            return;
        const notification = step.notifications.find(n => n.event === event);
        if (!notification)
            return;
        const notificationData = {
            instanceId: instance.id,
            workflowType: instance.workflowType,
            entityType: instance.entityType,
            requesterName: instance.requesterName,
            stepName: step.name,
            event,
        };
        for (const recipient of notification.recipients) {
            let userIds = [];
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
                    if (manager)
                        userIds = [manager.id];
                    break;
            }
            for (const userId of userIds) {
                for (const channel of notification.channels) {
                    await this.deps.sendNotification(userId, channel, notification.template || `workflow_${event.toLowerCase()}`, notificationData);
                }
            }
        }
    }
    /**
     * Emit workflow event
     */
    emitEvent(type, instance, data) {
        if (!this.options.enableEvents)
            return;
        const event = {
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
    async getWorkflow(instanceId) {
        return this.deps.getWorkflowInstance(instanceId);
    }
    /**
     * Withdraw a workflow (by requester)
     */
    async withdrawWorkflow(instanceId, requesterId) {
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
            id: (0, uuid_1.v4)(),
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
exports.WorkflowEngine = WorkflowEngine;
exports.default = WorkflowEngine;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZW5naW5lLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vc3JjL2VuZ2luZS50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7OztHQUdHOzs7QUFFSCwrQkFBb0M7QUFDcEMsaURBQTZDO0FBYzdDLDJDQUFpRDtBQUNqRCx5Q0FBaUc7QUE0QmpHLE1BQWEsY0FBZSxTQUFRLDRCQUEyQztJQUk3RSxZQUNVLElBQWdDLEVBQ3hDLE9BQStCO1FBRS9CLEtBQUssRUFBRSxDQUFDO1FBSEEsU0FBSSxHQUFKLElBQUksQ0FBNEI7UUFJeEMsSUFBSSxDQUFDLFFBQVEsR0FBRyxJQUFJLDJCQUFnQixDQUFDLElBQUksQ0FBQyxDQUFDO1FBQzNDLElBQUksQ0FBQyxPQUFPLEdBQUc7WUFDYixRQUFRLEVBQUUsSUFBSTtZQUNkLFlBQVksRUFBRSxJQUFJO1lBQ2xCLG1CQUFtQixFQUFFLElBQUk7WUFDekIsR0FBRyxPQUFPO1NBQ1gsQ0FBQztJQUNKLENBQUM7SUFFRDs7T0FFRztJQUNILEtBQUssQ0FBQyxjQUFjLENBQUMsT0FBOEI7UUFDakQsSUFBSSxDQUFDO1lBQ0gsMEJBQTBCO1lBQzFCLElBQUksVUFBVSxHQUE4QixJQUFJLENBQUM7WUFFakQsSUFBSSxPQUFPLENBQUMsZ0JBQWdCLEVBQUUsQ0FBQztnQkFDN0IsVUFBVSxHQUFHLE1BQU0sSUFBSSxDQUFDLElBQUksQ0FBQyxxQkFBcUIsQ0FBQyxPQUFPLENBQUMsZ0JBQWdCLENBQUMsQ0FBQztZQUMvRSxDQUFDO2lCQUFNLENBQUM7Z0JBQ04sVUFBVSxHQUFHLE1BQU0sSUFBSSxDQUFDLElBQUksQ0FBQywyQkFBMkIsQ0FDdEQsT0FBTyxDQUFDLFlBQVksRUFDcEIsT0FBTyxDQUFDLFNBQVMsQ0FDbEIsQ0FBQztZQUNKLENBQUM7WUFFRCxJQUFJLENBQUMsVUFBVSxFQUFFLENBQUM7Z0JBQ2hCLE9BQU8sRUFBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLEtBQUssRUFBRSwrQkFBK0IsRUFBRSxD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Q0FBQyxhQUFhO1lBQ3BDLFlBQVksRUFBRSxXQUFXO1lBQ3pCLE1BQU0sRUFBRSxRQUFRO1lBQ2hCLFFBQVEsRUFBRSx3QkFBd0I7WUFDbEMsU0FBUyxFQUFFLElBQUksSUFBSSxFQUFFO1NBQ3RCLENBQUMsQ0FBQztRQUVILElBQUksSUFBSSxDQUFDLE9BQU8sQ0FBQyxRQUFRLEVBQUUsQ0FBQztZQUMxQixNQUFNLElBQUksQ0FBQyxJQUFJLENBQUMsb0JBQW9CLENBQUMsUUFBUSxDQUFDLENBQUM7UUFDakQsQ0FBQztRQUVELElBQUksQ0FBQyxTQUFTLENBQUMsb0JBQW9CLEVBQUUsUUFBUSxFQUFFLEVBQUUsV0FBVyxFQUFFLFdBQVcsRUFBRSxDQUFDLENBQUM7UUFFN0UsT0FBTyxFQUFFLE9BQU8sRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLENBQUM7SUFDckMsQ0FBQztDQUNGO0FBeHRCRCx3Q0F3dEJDO0FBRUQsa0JBQWUsY0FBYyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBXb3JrZmxvdyBFbmdpbmUgQ29yZVxuICogSGFuZGxlcyB3b3JrZmxvdyBjcmVhdGlvbiwgcHJvZ3Jlc3Npb24sIGFuZCBjb21wbGV0aW9uXG4gKi9cblxuaW1wb3J0IHsgdjQgYXMgdXVpZHY0IH0gZnJvbSAndXVpZCc7XG5pbXBvcnQgeyBFdmVudEVtaXR0ZXIgfSBmcm9tICdldmVudGVtaXR0ZXIzJztcbmltcG9ydCB7XG4gIFdvcmtmbG93RGVmaW5pdGlvbixcbiAgV29ya2Zsb3dJbnN0YW5jZSxcbiAgV29ya2Zsb3dTdGVwLFxuICBXb3JrZmxvd1N0YXR1cyxcbiAgQXBwcm92YWxBY3Rpb24sXG4gIEFwcHJvdmFsUmVjb3JkLFxuICBBcHByb3ZhbFJlcXVlc3QsXG4gIFdvcmtmbG93Q3JlYXRlUmVxdWVzdCxcbiAgV29ya2Zsb3dSZXN1bHQsXG4gIFdvcmtmbG93RXZlbnQsXG4gIFBlbmRpbmdBcHByb3Zlcixcbn0gZnJvbSAnLi90eXBlcyc7XG5pbXBvcnQgeyBDb25kaXRpb25FdmFsdWF0b3IgfSBmcm9tICcuL2V2YWx1YXRvcic7XG5pbXBvcnQgeyBBcHByb3ZlclJlc29sdmVyLCBBcHByb3ZlclJlc29sdmVyRGVwZW5kZW5jaWVzLCBPcmdhbml6YXRpb25Db250ZXh0IH0gZnJvbSAnLi9yZXNvbHZlcic7XG5cbmV4cG9ydCBpbnRlcmZhY2UgV29ya2Zsb3dFbmdpbmVEZXBlbmRlbmNpZXMgZXh0ZW5kcyBBcHByb3ZlclJlc29sdmVyRGVwZW5kZW5jaWVzIHtcbiAgLy8gUGVyc2lzdGVuY2VcbiAgc2F2ZVdvcmtmbG93SW5zdGFuY2U6IChpbnN0YW5jZTogV29ya2Zsb3dJbnN0YW5jZSkgPT4gUHJvbWlzZTx2b2lkPjtcbiAgZ2V0V29ya2Zsb3dJbnN0YW5jZTogKGluc3RhbmNlSWQ6IHN0cmluZykgPT4gUHJvbWlzZTxXb3JrZmxvd0luc3RhbmNlIHwgbnVsbD47XG4gIGdldFdvcmtmbG93RGVmaW5pdGlvbjogKGRlZmluaXRpb25JZDogc3RyaW5nKSA9PiBQcm9taXNlPFdvcmtmbG93RGVmaW5pdGlvbiB8IG51bGw+O1xuICBnZXRXb3JrZmxvd0RlZmluaXRpb25CeVR5cGU6ICh0eXBlOiBzdHJpbmcsIGNvbXBhbnlJZDogc3RyaW5nKSA9PiBQcm9taXNlPFdvcmtmbG93RGVmaW5pdGlvbiB8IG51bGw+O1xuICBcbiAgLy8gRW50aXR5IG9wZXJhdGlvbnNcbiAgb25Xb3JrZmxvd0FwcHJvdmVkPzogKGluc3RhbmNlOiBXb3JrZmxvd0luc3RhbmNlKSA9PiBQcm9taXNlPHZvaWQ+O1xuICBvbldvcmtmbG93UmVqZWN0ZWQ/OiAoaW5zdGFuY2U6IFdvcmtmbG93SW5zdGFuY2UpID0+IFByb21pc2U8dm9pZD47XG4gIFxuICAvLyBOb3RpZmljYXRpb25zXG4gIHNlbmROb3RpZmljYXRpb24/OiAoXG4gICAgdXNlcklkOiBzdHJpbmcsXG4gICAgY2hhbm5lbDogc3RyaW5nLFxuICAgIHRlbXBsYXRlOiBzdHJpbmcsXG4gICAgZGF0YTogUmVjb3JkPHN0cmluZywgYW55PlxuICApID0+IFByb21pc2U8dm9pZD47XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgV29ya2Zsb3dFbmdpbmVPcHRpb25zIHtcbiAgYXV0b1NhdmU/OiBib29sZWFuO1xuICBlbmFibGVFdmVudHM/OiBib29sZWFuO1xuICBlbmFibGVOb3RpZmljYXRpb25zPzogYm9vbGVhbjtcbn1cblxuZXhwb3J0IGNsYXNzIFdvcmtmbG93RW5naW5lIGV4dGVuZHMgRXZlbnRFbWl0dGVyPFJlY29yZDxzdHJpbmcsIFdvcmtmbG93RXZlbnQ+PiB7XG4gIHByaXZhdGUgcmVzb2x2ZXI6IEFwcHJvdmVyUmVzb2x2ZXI7XG4gIHByaXZhdGUgb3B0aW9uczogV29ya2Zsb3dFbmdpbmVPcHRpb25zO1xuXG4gIGNvbnN0cnVjdG9yKFxuICAgIHByaXZhdGUgZGVwczogV29ya2Zsb3dFbmdpbmVEZXBlbmRlbmNpZXMsXG4gICAgb3B0aW9ucz86IFdvcmtmbG93RW5naW5lT3B0aW9uc1xuICApIHtcbiAgICBzdXBlcigpO1xuICAgIHRoaXMucmVzb2x2ZXIgPSBuZXcgQXBwcm92ZXJSZXNvbHZlcihkZXBzKTtcbiAgICB0aGlzLm9wdGlvbnMgPSB7XG4gICAgICBhdXRvU2F2ZTogdHJ1ZSxcbiAgICAgIGVuYWJsZUV2ZW50czogdHJ1ZSxcbiAgICAgIGVuYWJsZU5vdGlmaWNhdGlvbnM6IHRydWUsXG4gICAgICAuLi5vcHRpb25zLFxuICAgIH07XG4gIH1cblxuICAvKipcbiAgICogQ3JlYXRlIGFuZCBzdGFydCBhIG5ldyB3b3JrZmxvdyBpbnN0YW5jZVxuICAgKi9cbiAgYXN5bmMgY3JlYXRlV29ya2Zsb3cocmVxdWVzdDogV29ya2Zsb3dDcmVhdGVSZXF1ZXN0KTogUHJvbWlzZTxXb3JrZmxvd1Jlc3VsdD4ge1xuICAgIHRyeSB7XG4gICAgICAvLyBHZXQgd29ya2Zsb3cgZGVmaW5pdGlvblxuICAgICAgbGV0IGRlZmluaXRpb246IFdvcmtmbG93RGVmaW5pdGlvbiB8IG51bGwgPSBudWxsO1xuICAgICAgXG4gICAgICBpZiAocmVxdWVzdC5jdXN0b21Xb3JrZmxvd0lkKSB7XG4gICAgICAgIGRlZmluaXRpb24gPSBhd2FpdCB0aGlzLmRlcHMuZ2V0V29ya2Zsb3dEZWZpbml0aW9uKHJlcXVlc3QuY3VzdG9tV29ya2Zsb3dJZCk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBkZWZpbml0aW9uID0gYXdhaXQgdGhpcy5kZXBzLmdldFdvcmtmbG93RGVmaW5pdGlvbkJ5VHlwZShcbiAgICAgICAgICByZXF1ZXN0LndvcmtmbG93VHlwZSxcbiAgICAgICAgICByZXF1ZXN0LmNvbXBhbnlJZFxuICAgICAgICApO1xuICAgICAgfVxuXG4gICAgICBpZiAoIWRlZmluaXRpb24pIHtcbiAgICAgICAgcmV0dXJuIHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiAnV29ya2Zsb3cgZGVmaW5pdGlvbiBub3QgZm91bmQnIH07XG4gICAgICB9XG5cbiAgICAgIGlmICghZGVmaW5pdGlvbi5pc0FjdGl2ZSkge1xuICAgICAgICByZXR1cm4geyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6ICdXb3JrZmxvdyBpcyBub3QgYWN0aXZlJyB9O1xuICAgICAgfVxuXG4gICAgICAvLyBDaGVjayB0cmlnZ2VyIGNvbmRpdGlvbnNcbiAgICAgIGlmIChkZWZpbml0aW9uLnRyaWdnZXJDb25kaXRpb25zICYmIGRlZmluaXRpb24udHJpZ2dlckNvbmRpdGlvbnMubGVuZ3RoID4gMCkge1xuICAgICAgICBjb25zdCBzaG91bGRUcmlnZ2VyID0gQ29uZGl0aW9uRXZhbHVhdG9yLmV2YWx1YXRlQ29uZGl0aW9ucyhcbiAgICAgICAgICBkZWZpbml0aW9uLnRyaWdnZXJDb25kaXRpb25zLFxuICAgICAgICAgIHJlcXVlc3QuZW50aXR5RGF0YVxuICAgICAgICApO1xuICAgICAgICBpZiAoIXNob3VsZFRyaWdnZXIpIHtcbiAgICAgICAgICByZXR1cm4geyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6ICdXb3JrZmxvdyB0cmlnZ2VyIGNvbmRpdGlvbnMgbm90IG1ldCcgfTtcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICAvLyBHZXQgcmVxdWVzdGVyIGluZm9cbiAgICAgIGNvbnN0IHJlcXVlc3RlciA9IGF3YWl0IHRoaXMuZGVwcy5nZXRVc2VyQnlJZChyZXF1ZXN0LnJlcXVlc3RlcklkKTtcbiAgICAgIGlmICghcmVxdWVzdGVyKSB7XG4gICAgICAgIHJldHVybiB7IHN1Y2Nlc3M6IGZhbHNlLCBlcnJvcjogJ1JlcXVlc3RlciBub3QgZm91bmQnIH07XG4gICAgICB9XG5cbiAgICAgIC8vIEZpbmQgdGhlIGZpcnN0IGFwcGxpY2FibGUgc3RlcFxuICAgICAgY29uc3QgZmlyc3RTdGVwID0gYXdhaXQgdGhpcy5maW5kRmlyc3RBcHBsaWNhYmxlU3RlcChkZWZpbml0aW9uLnN0ZXBzLCByZXF1ZXN0LmVudGl0eURhdGEpO1xuICAgICAgaWYgKCFmaXJzdFN0ZXApIHtcbiAgICAgICAgcmV0dXJuIHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiAnTm8gYXBwbGljYWJsZSB3b3JrZmxvdyBzdGVwcyBmb3VuZCcgfTtcbiAgICAgIH1cblxuICAgICAgLy8gQ3JlYXRlIHdvcmtmbG93IGluc3RhbmNlXG4gICAgICBjb25zdCBpbnN0YW5jZTogV29ya2Zsb3dJbnN0YW5jZSA9IHtcbiAgICAgICAgaWQ6IHV1aWR2NCgpLFxuICAgICAgICB3b3JrZmxvd0RlZmluaXRpb25JZDogZGVmaW5pdGlvbi5pZCxcbiAgICAgICAgd29ya2Zsb3dUeXBlOiByZXF1ZXN0LndvcmtmbG93VHlwZSxcbiAgICAgICAgY29tcGFueUlkOiByZXF1ZXN0LmNvbXBhbnlJZCxcbiAgICAgICAgZW50aXR5VHlwZTogcmVxdWVzdC5lbnRpdHlUeXBlLFxuICAgICAgICBlbnRpdHlJZDogcmVxdWVzdC5lbnRpdHlJZCxcbiAgICAgICAgZW50aXR5RGF0YTogcmVxdWVzdC5lbnRpdHlEYXRhLFxuICAgICAgICBzdGF0dXM6ICdQRU5ESU5HJyxcbiAgICAgICAgY3VycmVudFN0ZXBJZDogZmlyc3RTdGVwLmlkLFxuICAgICAgICBjdXJyZW50U3RlcE9yZGVyOiBmaXJzdFN0ZXAub3JkZXIsXG4gICAgICAgIHJlcXVlc3RlcklkOiByZXF1ZXN0LnJlcXVlc3RlcklkLFxuICAgICAgICByZXF1ZXN0ZXJOYW1lOiByZXF1ZXN0ZXIubmFtZSxcbiAgICAgICAgcmVxdWVzdGVyRGVwYXJ0bWVudDogcmVxdWVzdGVyLmRlcGFydG1lbnRJZCB8fCAnVW5rbm93bicsXG4gICAgICAgIHByaW9yaXR5OiByZXF1ZXN0LnByaW9yaXR5IHx8ICdNRURJVU0nLFxuICAgICAgICBub3RlczogcmVxdWVzdC5ub3RlcyxcbiAgICAgICAgYXBwcm92YWxIaXN0b3J5OiBbXSxcbiAgICAgICAgc3VibWl0dGVkQXQ6IG5ldyBEYXRlKCksXG4gICAgICAgIHBlbmRpbmdBcHByb3ZlcnM6IFtdLFxuICAgICAgICBjb21wbGV0ZWRTdGVwczogW10sXG4gICAgICB9O1xuXG4gICAgICAvLyBTZXQgZXhwaXJhdGlvblxuICAgICAgaWYgKGRlZmluaXRpb24uc2V0dGluZ3MuZXhwaXJhdGlvbkRheXMpIHtcbiAgICAgICAgaW5zdGFuY2UuZXhwaXJlc0F0ID0gbmV3IERhdGUoXG4gICAgICAgICAgRGF0ZS5ub3coKSArIGRlZmluaXRpb24uc2V0dGluZ3MuZXhwaXJhdGlvbkRheXMgKiAyNCAqIDYwICogNjAgKiAxMDAwXG4gICAgICAgICk7XG4gICAgICB9XG5cbiAgICAgIC8vIFJlc29sdmUgYXBwcm92ZXJzIGZvciBmaXJzdCBzdGVwXG4gICAgICBjb25zdCBjb250ZXh0OiBPcmdhbml6YXRpb25Db250ZXh0ID0ge1xuICAgICAgICBjb21wYW55SWQ6IHJlcXVlc3QuY29tcGFueUlkLFxuICAgICAgICByZXF1ZXN0ZXJJZDogcmVxdWVzdC5yZXF1ZXN0ZXJJZCxcbiAgICAgICAgcmVxdWVzdGVyRGVwYXJ0bWVudElkOiByZXF1ZXN0ZXIuZGVwYXJ0bWVudElkLFxuICAgICAgfTtcblxuICAgICAgaW5zdGFuY2UucGVuZGluZ0FwcHJvdmVycyA9IGF3YWl0IHRoaXMucmVzb2x2ZXIucmVzb2x2ZVN0ZXBBcHByb3ZlcnMoZmlyc3RTdGVwLCBjb250ZXh0KTtcblxuICAgICAgaWYgKGluc3RhbmNlLnBlbmRpbmdBcHByb3ZlcnMubGVuZ3RoID09PSAwKSB7XG4gICAgICAgIHJldHVybiB7IHN1Y2Nlc3M6IGZhbHNlLCBlcnJvcjogJ05vIGFwcHJvdmVycyBmb3VuZCBmb3Igd29ya2Zsb3cgc3RlcCcgfTtcbiAgICAgIH1cblxuICAgICAgLy8gU2F2ZSBpbnN0YW5jZVxuICAgICAgaWYgKHRoaXMub3B0aW9ucy5hdXRvU2F2ZSkge1xuICAgICAgICBhd2FpdCB0aGlzLmRlcHMuc2F2ZVdvcmtmbG93SW5zdGFuY2UoaW5zdGFuY2UpO1xuICAgICAgfVxuXG4gICAgICAvLyBFbWl0IGV2ZW50XG4gICAgICB0aGlzLmVtaXRFdmVudCgnV09SS0ZMT1dfQ1JFQVRFRCcsIGluc3RhbmNlLCB7IHN0ZXA6IGZpcnN0U3RlcCB9KTtcblxuICAgICAgLy8gU2VuZCBub3RpZmljYXRpb25zXG4gICAgICBhd2FpdCB0aGlzLnNlbmRTdGVwTm90aWZpY2F0aW9ucyhpbnN0YW5jZSwgZmlyc3RTdGVwLCAnU1VCTUlUVEVEJywgY29udGV4dCk7XG5cbiAgICAgIHJldHVybiB7XG4gICAgICAgIHN1Y2Nlc3M6IHRydWUsXG4gICAgICAgIGluc3RhbmNlLFxuICAgICAgICBuZXh0U3RlcEFwcHJvdmVyczogaW5zdGFuY2UucGVuZGluZ0FwcHJvdmVycyxcbiAgICAgIH07XG4gICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgIHJldHVybiB7XG4gICAgICAgIHN1Y2Nlc3M6IGZhbHNlLFxuICAgICAgICBlcnJvcjogZXJyb3IgaW5zdGFuY2VvZiBFcnJvciA/IGVycm9yLm1lc3NhZ2UgOiAnVW5rbm93biBlcnJvcicsXG4gICAgICB9O1xuICAgIH1cbiAgfVxuXG4gIC8qKlxuICAgKiBQcm9jZXNzIGFuIGFwcHJvdmFsIGFjdGlvblxuICAgKi9cbiAgYXN5bmMgcHJvY2Vzc0FwcHJvdmFsKFxuICAgIGFwcHJvdmVySWQ6IHN0cmluZyxcbiAgICByZXF1ZXN0OiBBcHByb3ZhbFJlcXVlc3RcbiAgKTogUHJvbWlzZTxXb3JrZmxvd1Jlc3VsdD4ge1xuICAgIHRyeSB7XG4gICAgICAvLyBHZXQgd29ya2Zsb3cgaW5zdGFuY2VcbiAgICAgIGNvbnN0IGluc3RhbmNlID0gYXdhaXQgdGhpcy5kZXBzLmdldFdvcmtmbG93SW5zdGFuY2UocmVxdWVzdC5pbnN0YW5jZUlkKTtcbiAgICAgIGlmICghaW5zdGFuY2UpIHtcbiAgICAgICAgcmV0dXJuIHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiAnV29ya2Zsb3cgaW5zdGFuY2Ugbm90IGZvdW5kJyB9O1xuICAgICAgfVxuXG4gICAgICAvLyBWYWxpZGF0ZSBzdGF0dXNcbiAgICAgIGlmICghWydQRU5ESU5HJywgJ0lOX1BST0dSRVNTJ10uaW5jbHVkZXMoaW5zdGFuY2Uuc3RhdHVzKSkge1xuICAgICAgICByZXR1cm4geyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6IGBDYW5ub3QgcHJvY2VzcyB3b3JrZmxvdyBpbiAke2luc3RhbmNlLnN0YXR1c30gc3RhdHVzYCB9O1xuICAgICAgfVxuXG4gICAgICAvLyBDaGVjayBpZiB1c2VyIGlzIGEgcGVuZGluZyBhcHByb3ZlclxuICAgICAgY29uc3QgYXBwcm92ZXJSZWNvcmQgPSBpbnN0YW5jZS5wZW5kaW5nQXBwcm92ZXJzLmZpbmQoYSA9PiBhLnVzZXJJZCA9PT0gYXBwcm92ZXJJZCk7XG4gICAgICBpZiAoIWFwcHJvdmVyUmVjb3JkKSB7XG4gICAgICAgIHJldHVybiB7IHN1Y2Nlc3M6IGZhbHNlLCBlcnJvcjogJ1VzZXIgaXMgbm90IGF1dGhvcml6ZWQgdG8gYXBwcm92ZSB0aGlzIHN0ZXAnIH07XG4gICAgICB9XG5cbiAgICAgIC8vIEdldCB3b3JrZmxvdyBkZWZpbml0aW9uXG4gICAgICBjb25zdCBkZWZpbml0aW9uID0gYXdhaXQgdGhpcy5kZXBzLmdldFdvcmtmbG93RGVmaW5pdGlvbihpbnN0YW5jZS53b3JrZmxvd0RlZmluaXRpb25JZCk7XG4gICAgICBpZiAoIWRlZmluaXRpb24pIHtcbiAgICAgICAgcmV0dXJuIHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiAnV29ya2Zsb3cgZGVmaW5pdGlvbiBub3QgZm91bmQnIH07XG4gICAgICB9XG5cbiAgICAgIC8vIEdldCBjdXJyZW50IHN0ZXBcbiAgICAgIGNvbnN0IGN1cnJlbnRTdGVwID0gZGVmaW5pdGlvbi5zdGVwcy5maW5kKHMgPT4gcy5pZCA9PT0gaW5zdGFuY2UuY3VycmVudFN0ZXBJZCk7XG4gICAgICBpZiAoIWN1cnJlbnRTdGVwKSB7XG4gICAgICAgIHJldHVybiB7IHN1Y2Nlc3M6IGZhbHNlLCBlcnJvcjogJ0N1cnJlbnQgc3RlcCBub3QgZm91bmQnIH07XG4gICAgICB9XG5cbiAgICAgIC8vIFZhbGlkYXRlIGFjdGlvbiBpcyBhbGxvd2VkXG4gICAgICBpZiAoIWN1cnJlbnRTdGVwLmFsbG93ZWRBY3Rpb25zLmluY2x1ZGVzKHJlcXVlc3QuYWN0aW9uKSkge1xuICAgICAgICByZXR1cm4geyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6IGBBY3Rpb24gJHtyZXF1ZXN0LmFjdGlvbn0gaXMgbm90IGFsbG93ZWQgZm9yIHRoaXMgc3RlcGAgfTtcbiAgICAgIH1cblxuICAgICAgLy8gR2V0IGFwcHJvdmVyIGluZm9cbiAgICAgIGNvbnN0IGFwcHJvdmVyID0gYXdhaXQgdGhpcy5kZXBzLmdldFVzZXJCeUlkKGFwcHJvdmVySWQpO1xuICAgICAgaWYgKCFhcHByb3Zlcikge1xuICAgICAgICByZXR1cm4geyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6ICdBcHByb3ZlciBub3QgZm91bmQnIH07XG4gICAgICB9XG5cbiAgICAgIC8vIENyZWF0ZSBhcHByb3ZhbCByZWNvcmRcbiAgICAgIGNvbnN0IGFwcHJvdmFsUmVjb3JkOiBBcHByb3ZhbFJlY29yZCA9IHtcbiAgICAgICAgaWQ6IHV1aWR2NCgpLFxuICAgICAgICBzdGVwSWQ6IGN1cnJlbnRTdGVwLmlkLFxuICAgICAgICBzdGVwTmFtZTogY3VycmVudFN0ZXAubmFtZSxcbiAgICAgICAgYXBwcm92ZXJJZDogYXBwcm92ZXJJZCxcbiAgICAgICAgYXBwcm92ZXJOYW1lOiBhcHByb3Zlci5uYW1lLFxuICAgICAgICBhcHByb3ZlclJvbGU6IGFwcHJvdmVyLnJvbGUgfHwgJ1Vua25vd24nLFxuICAgICAgICBhY3Rpb246IHJlcXVlc3QuYWN0aW9uLFxuICAgICAgICBjb21tZW50czogcmVxdWVzdC5jb21tZW50cyxcbiAgICAgICAgYXR0YWNobWVudHM6IHJlcXVlc3QuYXR0YWNobWVudHMsXG4gICAgICAgIGRlbGVnYXRlZEZyb206IHJlcXVlc3QubWV0YWRhdGE/LmRlbGVnYXRlZEZyb20sXG4gICAgICAgIHRpbWVzdGFtcDogbmV3IERhdGUoKSxcbiAgICAgICAgbWV0YWRhdGE6IHJlcXVlc3QubWV0YWRhdGEsXG4gICAgICB9O1xuXG4gICAgICBpbnN0YW5jZS5hcHByb3ZhbEhpc3RvcnkucHVzaChhcHByb3ZhbFJlY29yZCk7XG5cbiAgICAgIC8vIFByb2Nlc3MgYWN0aW9uXG4gICAgICBjb25zdCBjb250ZXh0OiBPcmdhbml6YXRpb25Db250ZXh0ID0ge1xuICAgICAgICBjb21wYW55SWQ6IGluc3RhbmNlLmNvbXBhbnlJZCxcbiAgICAgICAgcmVxdWVzdGVySWQ6IGluc3RhbmNlLnJlcXVlc3RlcklkLFxuICAgICAgICByZXF1ZXN0ZXJEZXBhcnRtZW50SWQ6IGluc3RhbmNlLnJlcXVlc3RlckRlcGFydG1lbnQsXG4gICAgICB9O1xuXG4gICAgICBzd2l0Y2ggKHJlcXVlc3QuYWN0aW9uKSB7XG4gICAgICAgIGNhc2UgJ0FQUFJPVkUnOlxuICAgICAgICAgIHJldHVybiB0aGlzLmhhbmRsZUFwcHJvdmFsKGluc3RhbmNlLCBkZWZpbml0aW9uLCBjdXJyZW50U3RlcCwgYXBwcm92YWxSZWNvcmQsIGNvbnRleHQpO1xuXG4gICAgICAgIGNhc2UgJ1JFSkVDVCc6XG4gICAgICAgICAgcmV0dXJuIHRoaXMuaGFuZGxlUmVqZWN0aW9uKGluc3RhbmNlLCBkZWZpbml0aW9uLCBjdXJyZW50U3RlcCwgYXBwcm92YWxSZWNvcmQsIGNvbnRleHQpO1xuXG4gICAgICAgIGNhc2UgJ0RFTEVHQVRFJzpcbiAgICAgICAgICByZXR1cm4gdGhpcy5oYW5kbGVEZWxlZ2F0aW9uKGluc3RhbmNlLCBjdXJyZW50U3RlcCwgYXBwcm92ZXJJZCwgcmVxdWVzdCwgY29udGV4dCk7XG5cbiAgICAgICAgY2FzZSAnUkVRVUVTVF9JTkZPJzpcbiAgICAgICAgICByZXR1cm4gdGhpcy5oYW5kbGVJbmZvUmVxdWVzdChpbnN0YW5jZSwgY3VycmVudFN0ZXAsIGFwcHJvdmFsUmVjb3JkLCBjb250ZXh0KTtcblxuICAgICAgICBjYXNlICdIT0xEJzpcbiAgICAgICAgICByZXR1cm4gdGhpcy5oYW5kbGVIb2xkKGluc3RhbmNlLCBhcHByb3ZhbFJlY29yZCk7XG5cbiAgICAgICAgY2FzZSAnQ0FOQ0VMJzpcbiAgICAgICAgICByZXR1cm4gdGhpcy5oYW5kbGVDYW5jZWxsYXRpb24oaW5zdGFuY2UsIGFwcHJvdmFsUmVjb3JkKTtcblxuICAgICAgICBjYXNlICdFU0NBTEFURSc6XG4gICAgICAgICAgcmV0dXJuIHRoaXMuaGFuZGxlRXNjYWxhdGlvbihpbnN0YW5jZSwgZGVmaW5pdGlvbiwgY3VycmVudFN0ZXAsIGFwcHJvdmVySWQsIGNvbnRleHQpO1xuXG4gICAgICAgIGRlZmF1bHQ6XG4gICAgICAgICAgcmV0dXJuIHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiAnVW5rbm93biBhY3Rpb24nIH07XG4gICAgICB9XG4gICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgIHJldHVybiB7XG4gICAgICAgIHN1Y2Nlc3M6IGZhbHNlLFxuICAgICAgICBlcnJvcjogZXJyb3IgaW5zdGFuY2VvZiBFcnJvciA/IGVycm9yLm1lc3NhZ2UgOiAnVW5rbm93biBlcnJvcicsXG4gICAgICB9O1xuICAgIH1cbiAgfVxuXG4gIC8qKlxuICAgKiBIYW5kbGUgYXBwcm92YWwgYWN0aW9uXG4gICAqL1xuICBwcml2YXRlIGFzeW5jIGhhbmRsZUFwcHJvdmFsKFxuICAgIGluc3RhbmNlOiBXb3JrZmxvd0luc3RhbmNlLFxuICAgIGRlZmluaXRpb246IFdvcmtmbG93RGVmaW5pdGlvbixcbiAgICBjdXJyZW50U3RlcDogV29ya2Zsb3dTdGVwLFxuICAgIHJlY29yZDogQXBwcm92YWxSZWNvcmQsXG4gICAgY29udGV4dDogT3JnYW5pemF0aW9uQ29udGV4dFxuICApOiBQcm9taXNlPFdvcmtmbG93UmVzdWx0PiB7XG4gICAgLy8gUmVtb3ZlIGFwcHJvdmVyIGZyb20gcGVuZGluZ1xuICAgIGluc3RhbmNlLnBlbmRpbmdBcHByb3ZlcnMgPSBpbnN0YW5jZS5wZW5kaW5nQXBwcm92ZXJzLmZpbHRlcihcbiAgICAgIGEgPT4gYS51c2VySWQgIT09IHJlY29yZC5hcHByb3ZlcklkXG4gICAgKTtcblxuICAgIC8vIENoZWNrIGlmIHN0ZXAgaXMgY29tcGxldGUgYmFzZWQgb24gYXBwcm92YWwgbW9kZVxuICAgIGNvbnN0IHN0ZXBDb21wbGV0ZSA9IHRoaXMuaXNTdGVwQ29tcGxldGUoaW5zdGFuY2UsIGN1cnJlbnRTdGVwKTtcblxuICAgIGlmIChzdGVwQ29tcGxldGUpIHtcbiAgICAgIC8vIE1hcmsgc3RlcCBhcyBjb21wbGV0ZWRcbiAgICAgIGluc3RhbmNlLmNvbXBsZXRlZFN0ZXBzLnB1c2goY3VycmVudFN0ZXAuaWQpO1xuICAgICAgXG4gICAgICAvLyBGaW5kIG5leHQgc3RlcFxuICAgICAgY29uc3QgbmV4dFN0ZXAgPSBhd2FpdCB0aGlzLmZpbmROZXh0U3RlcChkZWZpbml0aW9uLCBpbnN0YW5jZSwgY29udGV4dCk7XG5cbiAgICAgIGlmIChuZXh0U3RlcCkge1xuICAgICAgICAvLyBNb3ZlIHRvIG5leHQgc3RlcFxuICAgICAgICBpbnN0YW5jZS5jdXJyZW50U3RlcElkID0gbmV4dFN0ZXAuaWQ7XG4gICAgICAgIGluc3RhbmNlLmN1cnJlbnRTdGVwT3JkZXIgPSBuZXh0U3RlcC5vcmRlcjtcbiAgICAgICAgaW5zdGFuY2Uuc3RhdHVzID0gJ0lOX1BST0dSRVNTJztcbiAgICAgICAgaW5zdGFuY2UucGVuZGluZ0FwcHJvdmVycyA9IGF3YWl0IHRoaXMucmVzb2x2ZXIucmVzb2x2ZVN0ZXBBcHByb3ZlcnMobmV4dFN0ZXAsIGNvbnRleHQpO1xuXG4gICAgICAgIGlmICh0aGlzLm9wdGlvbnMuYXV0b1NhdmUpIHtcbiAgICAgICAgICBhd2FpdCB0aGlzLmRlcHMuc2F2ZVdvcmtmbG93SW5zdGFuY2UoaW5zdGFuY2UpO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5lbWl0RXZlbnQoJ1NURVBfQ09NUExFVEVEJywgaW5zdGFuY2UsIHsgc3RlcDogY3VycmVudFN0ZXAgfSk7XG4gICAgICAgIHRoaXMuZW1pdEV2ZW50KCdTVEVQX1NUQVJURUQnLCBpbnN0YW5jZSwgeyBzdGVwOiBuZXh0U3RlcCB9KTtcbiAgICAgICAgYXdhaXQgdGhpcy5zZW5kU3RlcE5vdGlmaWNhdGlvbnMoaW5zdGFuY2UsIG5leHRTdGVwLCAnU1VCTUlUVEVEJywgY29udGV4dCk7XG5cbiAgICAgICAgcmV0dXJuIHsgc3VjY2VzczogdHJ1ZSwgaW5zdGFuY2UsIG5leHRTdGVwQXBwcm92ZXJzOiBpbnN0YW5jZS5wZW5kaW5nQXBwcm92ZXJzIH07XG4gICAgICB9IGVsc2Uge1xuICAgICAgICAvLyBXb3JrZmxvdyBjb21wbGV0ZVxuICAgICAgICBpbnN0YW5jZS5zdGF0dXMgPSAnQVBQUk9WRUQnO1xuICAgICAgICBpbnN0YW5jZS5jb21wbGV0ZWRBdCA9IG5ldyBEYXRlKCk7XG4gICAgICAgIGluc3RhbmNlLnBlbmRpbmdBcHByb3ZlcnMgPSBbXTtcblxuICAgICAgICBpZiAodGhpcy5vcHRpb25zLmF1dG9TYXZlKSB7XG4gICAgICAgICAgYXdhaXQgdGhpcy5kZXBzLnNhdmVXb3JrZmxvd0luc3RhbmNlKGluc3RhbmNlKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHRoaXMuZW1pdEV2ZW50KCdXT1JLRkxPV19DT01QTEVURUQnLCBpbnN0YW5jZSwge30pO1xuICAgICAgICBhd2FpdCB0aGlzLnNlbmRTdGVwTm90aWZpY2F0aW9ucyhpbnN0YW5jZSwgY3VycmVudFN0ZXAsICdBUFBST1ZFRCcsIGNvbnRleHQpO1xuXG4gICAgICAgIC8vIENhbGwgY29tcGxldGlvbiBoYW5kbGVyXG4gICAgICAgIGlmICh0aGlzLmRlcHMub25Xb3JrZmxvd0FwcHJvdmVkKSB7XG4gICAgICAgICAgYXdhaXQgdGhpcy5kZXBzLm9uV29ya2Zsb3dBcHByb3ZlZChpbnN0YW5jZSk7XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4geyBzdWNjZXNzOiB0cnVlLCBpbnN0YW5jZSB9O1xuICAgICAgfVxuICAgIH0gZWxzZSB7XG4gICAgICAvLyBTdGVwIHN0aWxsIHBlbmRpbmcgb3RoZXIgYXBwcm92YWxzXG4gICAgICBpZiAodGhpcy5vcHRpb25zLmF1dG9TYXZlKSB7XG4gICAgICAgIGF3YWl0IHRoaXMuZGVwcy5zYXZlV29ya2Zsb3dJbnN0YW5jZShpbnN0YW5jZSk7XG4gICAgICB9XG5cbiAgICAgIHRoaXMuZW1pdEV2ZW50KCdBUFBST1ZBTF9SRUNFSVZFRCcsIGluc3RhbmNlLCB7IHJlY29yZCB9KTtcblxuICAgICAgcmV0dXJuIHsgc3VjY2VzczogdHJ1ZSwgaW5zdGFuY2UsIG5leHRTdGVwQXBwcm92ZXJzOiBpbnN0YW5jZS5wZW5kaW5nQXBwcm92ZXJzIH07XG4gICAgfVxuICB9XG5cbiAgLyoqXG4gICAqIEhhbmRsZSByZWplY3Rpb24gYWN0aW9uXG4gICAqL1xuICBwcml2YXRlIGFzeW5jIGhhbmRsZVJlamVjdGlvbihcbiAgICBpbnN0YW5jZTogV29ya2Zsb3dJbnN0YW5jZSxcbiAgICBkZWZpbml0aW9uOiBXb3JrZmxvd0RlZmluaXRpb24sXG4gICAgY3VycmVudFN0ZXA6IFdvcmtmbG93U3RlcCxcbiAgICByZWNvcmQ6IEFwcHJvdmFsUmVjb3JkLFxuICAgIGNvbnRleHQ6IE9yZ2FuaXphdGlvbkNvbnRleHRcbiAgKTogUHJvbWlzZTxXb3JrZmxvd1Jlc3VsdD4ge1xuICAgIGluc3RhbmNlLnN0YXR1cyA9ICdSRUpFQ1RFRCc7XG4gICAgaW5zdGFuY2UuY29tcGxldGVkQXQgPSBuZXcgRGF0ZSgpO1xuICAgIGluc3RhbmNlLnBlbmRpbmdBcHByb3ZlcnMgPSBbXTtcblxuICAgIGlmICh0aGlzLm9wdGlvbnMuYXV0b1NhdmUpIHtcbiAgICAgIGF3YWl0IHRoaXMuZGVwcy5zYXZlV29ya2Zsb3dJbnN0YW5jZShpbnN0YW5jZSk7XG4gICAgfVxuXG4gICAgdGhpcy5lbWl0RXZlbnQoJ1dPUktGTE9XX1JFSkVDVEVEJywgaW5zdGFuY2UsIHsgcmVjb3JkIH0pO1xuICAgIGF3YWl0IHRoaXMuc2VuZFN0ZXBOb3RpZmljYXRpb25zKGluc3RhbmNlLCBjdXJyZW50U3RlcCwgJ1JFSkVDVEVEJywgY29udGV4dCk7XG5cbiAgICAvLyBDYWxsIHJlamVjdGlvbiBoYW5kbGVyXG4gICAgaWYgKHRoaXMuZGVwcy5vbldvcmtmbG93UmVqZWN0ZWQpIHtcbiAgICAgIGF3YWl0IHRoaXMuZGVwcy5vbldvcmtmbG93UmVqZWN0ZWQoaW5zdGFuY2UpO1xuICAgIH1cblxuICAgIHJldHVybiB7IHN1Y2Nlc3M6IHRydWUsIGluc3RhbmNlIH07XG4gIH1cblxuICAvKipcbiAgICogSGFuZGxlIGRlbGVnYXRpb25cbiAgICovXG4gIHByaXZhdGUgYXN5bmMgaGFuZGxlRGVsZWdhdGlvbihcbiAgICBpbnN0YW5jZTogV29ya2Zsb3dJbnN0YW5jZSxcbiAgICBjdXJyZW50U3RlcDogV29ya2Zsb3dTdGVwLFxuICAgIGN1cnJlbnRBcHByb3ZlcklkOiBzdHJpbmcsXG4gICAgcmVxdWVzdDogQXBwcm92YWxSZXF1ZXN0LFxuICAgIGNvbnRleHQ6IE9yZ2FuaXphdGlvbkNvbnRleHRcbiAgKTogUHJvbWlzZTxXb3JrZmxvd1Jlc3VsdD4ge1xuICAgIGlmICghcmVxdWVzdC5kZWxlZ2F0ZVRvKSB7XG4gICAgICByZXR1cm4geyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6ICdEZWxlZ2F0ZSB0YXJnZXQgbm90IHNwZWNpZmllZCcgfTtcbiAgICB9XG5cbiAgICBjb25zdCBkZWxlZ2F0ZWUgPSBhd2FpdCB0aGlzLmRlcHMuZ2V0VXNlckJ5SWQocmVxdWVzdC5kZWxlZ2F0ZVRvKTtcbiAgICBpZiAoIWRlbGVnYXRlZSkge1xuICAgICAgcmV0dXJuIHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiAnRGVsZWdhdGVlIG5vdCBmb3VuZCcgfTtcbiAgICB9XG5cbiAgICAvLyBSZW1vdmUgY3VycmVudCBhcHByb3ZlciBhbmQgYWRkIGRlbGVnYXRlZVxuICAgIGluc3RhbmNlLnBlbmRpbmdBcHByb3ZlcnMgPSBpbnN0YW5jZS5wZW5kaW5nQXBwcm92ZXJzLmZpbHRlcihcbiAgICAgIGEgPT4gYS51c2VySWQgIT09IGN1cnJlbnRBcHByb3ZlcklkXG4gICAgKTtcblxuICAgIGluc3RhbmNlLnBlbmRpbmdBcHByb3ZlcnMucHVzaCh7XG4gICAgICB1c2VySWQ6IGRlbGVnYXRlZS5pZCxcbiAgICAgIHVzZXJOYW1lOiBkZWxlZ2F0ZWUubmFtZSxcbiAgICAgIHVzZXJFbWFpbDogZGVsZWdhdGVlLmVtYWlsLFxuICAgICAgc3RlcElkOiBjdXJyZW50U3RlcC5pZCxcbiAgICAgIHN0ZXBOYW1lOiBjdXJyZW50U3RlcC5uYW1lLFxuICAgICAgYXNzaWduZWRBdDogbmV3IERhdGUoKSxcbiAgICAgIGR1ZUF0OiBjdXJyZW50U3RlcC5zbGFIb3VycyA/IG5ldyBEYXRlKERhdGUubm93KCkgKyBjdXJyZW50U3RlcC5zbGFIb3VycyAqIDYwICogNjAgKiAxMDAwKSA6IHVuZGVmaW5lZCxcbiAgICAgIHJlbWluZGVyU2VudDogZmFsc2UsXG4gICAgICBlc2NhbGF0aW9uTGV2ZWw6IDAsXG4gICAgfSk7XG5cbiAgICBpZiAodGhpcy5vcHRpb25zLmF1dG9TYXZlKSB7XG4gICAgICBhd2FpdCB0aGlzLmRlcHMuc2F2ZVdvcmtmbG93SW5zdGFuY2UoaW5zdGFuY2UpO1xuICAgIH1cblxuICAgIHJldHVybiB7IHN1Y2Nlc3M6IHRydWUsIGluc3RhbmNlLCBuZXh0U3RlcEFwcHJvdmVyczogaW5zdGFuY2UucGVuZGluZ0FwcHJvdmVycyB9O1xuICB9XG5cbiAgLyoqXG4gICAqIEhhbmRsZSBpbmZvcm1hdGlvbiByZXF1ZXN0XG4gICAqL1xuICBwcml2YXRlIGFzeW5jIGhhbmRsZUluZm9SZXF1ZXN0KFxuICAgIGluc3RhbmNlOiBXb3JrZmxvd0luc3RhbmNlLFxuICAgIGN1cnJlbnRTdGVwOiBXb3JrZmxvd1N0ZXAsXG4gICAgcmVjb3JkOiBBcHByb3ZhbFJlY29yZCxcbiAgICBjb250ZXh0OiBPcmdhbml6YXRpb25Db250ZXh0XG4gICk6IFByb21pc2U8V29ya2Zsb3dSZXN1bHQ+IHtcbiAgICBpbnN0YW5jZS5zdGF0dXMgPSAnT05fSE9MRCc7XG5cbiAgICBpZiAodGhpcy5vcHRpb25zLmF1dG9TYXZlKSB7XG4gICAgICBhd2FpdCB0aGlzLmRlcHMuc2F2ZVdvcmtmbG93SW5zdGFuY2UoaW5zdGFuY2UpO1xuICAgIH1cblxuICAgIC8vIE5vdGlmeSByZXF1ZXN0ZXJcbiAgICBhd2FpdCB0aGlzLnNlbmRTdGVwTm90aWZpY2F0aW9ucyhpbnN0YW5jZSwgY3VycmVudFN0ZXAsICdSRU1JTkRFUicsIGNvbnRleHQpO1xuXG4gICAgcmV0dXJuIHsgc3VjY2VzczogdHJ1ZSwgaW5zdGFuY2UgfTtcbiAgfVxuXG4gIC8qKlxuICAgKiBIYW5kbGUgaG9sZFxuICAgKi9cbiAgcHJpdmF0ZSBhc3luYyBoYW5kbGVIb2xkKFxuICAgIGluc3RhbmNlOiBXb3JrZmxvd0luc3RhbmNlLFxuICAgIHJlY29yZDogQXBwcm92YWxSZWNvcmRcbiAgKTogUHJvbWlzZTxXb3JrZmxvd1Jlc3VsdD4ge1xuICAgIGluc3RhbmNlLnN0YXR1cyA9ICdPTl9IT0xEJztcblxuICAgIGlmICh0aGlzLm9wdGlvbnMuYXV0b1NhdmUpIHtcbiAgICAgIGF3YWl0IHRoaXMuZGVwcy5zYXZlV29ya2Zsb3dJbnN0YW5jZShpbnN0YW5jZSk7XG4gICAgfVxuXG4gICAgcmV0dXJuIHsgc3VjY2VzczogdHJ1ZSwgaW5zdGFuY2UgfTtcbiAgfVxuXG4gIC8qKlxuICAgKiBIYW5kbGUgY2FuY2VsbGF0aW9uXG4gICAqL1xuICBwcml2YXRlIGFzeW5jIGhhbmRsZUNhbmNlbGxhdGlvbihcbiAgICBpbnN0YW5jZTogV29ya2Zsb3dJbnN0YW5jZSxcbiAgICByZWNvcmQ6IEFwcHJvdmFsUmVjb3JkXG4gICk6IFByb21pc2U8V29ya2Zsb3dSZXN1bHQ+IHtcbiAgICBpbnN0YW5jZS5zdGF0dXMgPSAnQ0FOQ0VMTEVEJztcbiAgICBpbnN0YW5jZS5jb21wbGV0ZWRBdCA9IG5ldyBEYXRlKCk7XG4gICAgaW5zdGFuY2UucGVuZGluZ0FwcHJvdmVycyA9IFtdO1xuXG4gICAgaWYgKHRoaXMub3B0aW9ucy5hdXRvU2F2ZSkge1xuICAgICAgYXdhaXQgdGhpcy5kZXBzLnNhdmVXb3JrZmxvd0luc3RhbmNlKGluc3RhbmNlKTtcbiAgICB9XG5cbiAgICB0aGlzLmVtaXRFdmVudCgnV09SS0ZMT1dfQ0FOQ0VMTEVEJywgaW5zdGFuY2UsIHsgcmVjb3JkIH0pO1xuXG4gICAgcmV0dXJuIHsgc3VjY2VzczogdHJ1ZSwgaW5zdGFuY2UgfTtcbiAgfVxuXG4gIC8qKlxuICAgKiBIYW5kbGUgZXNjYWxhdGlvblxuICAgKi9cbiAgcHJpdmF0ZSBhc3luYyBoYW5kbGVFc2NhbGF0aW9uKFxuICAgIGluc3RhbmNlOiBXb3JrZmxvd0luc3RhbmNlLFxuICAgIGRlZmluaXRpb246IFdvcmtmbG93RGVmaW5pdGlvbixcbiAgICBjdXJyZW50U3RlcDogV29ya2Zsb3dTdGVwLFxuICAgIGN1cnJlbnRBcHByb3ZlcklkOiBzdHJpbmcsXG4gICAgY29udGV4dDogT3JnYW5pemF0aW9uQ29udGV4dFxuICApOiBQcm9taXNlPFdvcmtmbG93UmVzdWx0PiB7XG4gICAgaWYgKCFjdXJyZW50U3RlcC5lc2NhbGF0aW9uPy5lbmFibGVkKSB7XG4gICAgICByZXR1cm4geyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6ICdFc2NhbGF0aW9uIG5vdCBlbmFibGVkIGZvciB0aGlzIHN0ZXAnIH07XG4gICAgfVxuXG4gICAgY29uc3QgY3VycmVudEFwcHJvdmVyID0gaW5zdGFuY2UucGVuZGluZ0FwcHJvdmVycy5maW5kKGEgPT4gYS51c2VySWQgPT09IGN1cnJlbnRBcHByb3ZlcklkKTtcbiAgICBpZiAoIWN1cnJlbnRBcHByb3Zlcikge1xuICAgICAgcmV0dXJuIHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiAnQXBwcm92ZXIgbm90IGZvdW5kJyB9O1xuICAgIH1cblxuICAgIGlmIChjdXJyZW50QXBwcm92ZXIuZXNjYWxhdGlvbkxldmVsID49IChjdXJyZW50U3RlcC5lc2NhbGF0aW9uLm1heEVzY2FsYXRpb25zIHx8IDEpKSB7XG4gICAgICByZXR1cm4geyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6ICdNYXhpbXVtIGVzY2FsYXRpb24gbGV2ZWwgcmVhY2hlZCcgfTtcbiAgICB9XG5cbiAgICAvLyBSZXNvbHZlIGVzY2FsYXRpb24gYXBwcm92ZXJcbiAgICBjb25zdCBlc2NhbGF0aW9uQXBwcm92ZXIgPSBhd2FpdCB0aGlzLnJlc29sdmVyLnJlc29sdmVFc2NhbGF0aW9uQXBwcm92ZXIoXG4gICAgICBjdXJyZW50U3RlcC5lc2NhbGF0aW9uLmVzY2FsYXRlVG8sXG4gICAgICBjb250ZXh0LFxuICAgICAgY3VycmVudEFwcHJvdmVyLmVzY2FsYXRpb25MZXZlbCArIDFcbiAgICApO1xuXG4gICAgaWYgKCFlc2NhbGF0aW9uQXBwcm92ZXIpIHtcbiAgICAgIHJldHVybiB7IHN1Y2Nlc3M6IGZhbHNlLCBlcnJvcjogJ05vIGVzY2FsYXRpb24gYXBwcm92ZXIgZm91bmQnIH07XG4gICAgfVxuXG4gICAgLy8gQWRkIG5ldyBhcHByb3ZlclxuICAgIGluc3RhbmNlLnBlbmRpbmdBcHByb3ZlcnMucHVzaCh7XG4gICAgICB1c2VySWQ6IGVzY2FsYXRpb25BcHByb3Zlci5pZCxcbiAgICAgIHVzZXJOYW1lOiBlc2NhbGF0aW9uQXBwcm92ZXIubmFtZSxcbiAgICAgIHVzZXJFbWFpbDogZXNjYWxhdGlvbkFwcHJvdmVyLmVtYWlsLFxuICAgICAgc3RlcElkOiBjdXJyZW50U3RlcC5pZCxcbiAgICAgIHN0ZXBOYW1lOiBjdXJyZW50U3RlcC5uYW1lLFxuICAgICAgYXNzaWduZWRBdDogbmV3IERhdGUoKSxcbiAgICAgIGR1ZUF0OiBjdXJyZW50U3RlcC5zbGFIb3VycyA/IG5ldyBEYXRlKERhdGUubm93KCkgKyBjdXJyZW50U3RlcC5zbGFIb3VycyAqIDYwICogNjAgKiAxMDAwKSA6IHVuZGVmaW5lZCxcbiAgICAgIHJlbWluZGVyU2VudDogZmFsc2UsXG4gICAgICBlc2NhbGF0aW9uTGV2ZWw6IGN1cnJlbnRBcHByb3Zlci5lc2NhbGF0aW9uTGV2ZWwgKyAxLFxuICAgIH0pO1xuXG4gICAgaWYgKHRoaXMub3B0aW9ucy5hdXRvU2F2ZSkge1xuICAgICAgYXdhaXQgdGhpcy5kZXBzLnNhdmVXb3JrZmxvd0luc3RhbmNlKGluc3RhbmNlKTtcbiAgICB9XG5cbiAgICB0aGlzLmVtaXRFdmVudCgnV09SS0ZMT1dfRVNDQUxBVEVEJywgaW5zdGFuY2UsIHsgZXNjYWxhdGVUbzogZXNjYWxhdGlvbkFwcHJvdmVyIH0pO1xuICAgIGF3YWl0IHRoaXMuc2VuZFN0ZXBOb3RpZmljYXRpb25zKGluc3RhbmNlLCBjdXJyZW50U3RlcCwgJ0VTQ0FMQVRFRCcsIGNvbnRleHQpO1xuXG4gICAgcmV0dXJuIHsgc3VjY2VzczogdHJ1ZSwgaW5zdGFuY2UsIG5leHRTdGVwQXBwcm92ZXJzOiBpbnN0YW5jZS5wZW5kaW5nQXBwcm92ZXJzIH07XG4gIH1cblxuICAvKipcbiAgICogQ2hlY2sgaWYgc3RlcCBpcyBjb21wbGV0ZSBiYXNlZCBvbiBhcHByb3ZhbCBtb2RlXG4gICAqL1xuICBwcml2YXRlIGlzU3RlcENvbXBsZXRlKGluc3RhbmNlOiBXb3JrZmxvd0luc3RhbmNlLCBzdGVwOiBXb3JrZmxvd1N0ZXApOiBib29sZWFuIHtcbiAgICBjb25zdCBhcHByb3ZhbHMgPSBpbnN0YW5jZS5hcHByb3ZhbEhpc3RvcnkuZmlsdGVyKFxuICAgICAgaCA9PiBoLnN0ZXBJZCA9PT0gc3RlcC5pZCAmJiBoLmFjdGlvbiA9PT0gJ0FQUFJPVkUnXG4gICAgKTtcblxuICAgIHN3aXRjaCAoc3RlcC5hcHByb3ZhbE1vZGUpIHtcbiAgICAgIGNhc2UgJ0FOWSc6XG4gICAgICAgIHJldHVybiBhcHByb3ZhbHMubGVuZ3RoID49IDE7XG5cbiAgICAgIGNhc2UgJ0FMTCc6XG4gICAgICAgIHJldHVybiBpbnN0YW5jZS5wZW5kaW5nQXBwcm92ZXJzLmxlbmd0aCA9PT0gMDtcblxuICAgICAgY2FzZSAnTUFKT1JJVFknOlxuICAgICAgICBjb25zdCB0b3RhbEFwcHJvdmVycyA9IGFwcHJvdmFscy5sZW5ndGggKyBpbnN0YW5jZS5wZW5kaW5nQXBwcm92ZXJzLmZpbHRlcihcbiAgICAgICAgICBhID0+IGEuc3RlcElkID09PSBzdGVwLmlkXG4gICAgICAgICkubGVuZ3RoO1xuICAgICAgICByZXR1cm4gYXBwcm92YWxzLmxlbmd0aCA+IHRvdGFsQXBwcm92ZXJzIC8gMjtcblxuICAgICAgY2FzZSAnQ09VTlQnOlxuICAgICAgICByZXR1cm4gYXBwcm92YWxzLmxlbmd0aCA+PSAoc3RlcC5yZXF1aXJlZEFwcHJvdmFscyB8fCAxKTtcblxuICAgICAgZGVmYXVsdDpcbiAgICAgICAgcmV0dXJuIGZhbHNlO1xuICAgIH1cbiAgfVxuXG4gIC8qKlxuICAgKiBGaW5kIGZpcnN0IGFwcGxpY2FibGUgc3RlcFxuICAgKi9cbiAgcHJpdmF0ZSBhc3luYyBmaW5kRmlyc3RBcHBsaWNhYmxlU3RlcChcbiAgICBzdGVwczogV29ya2Zsb3dTdGVwW10sXG4gICAgZW50aXR5RGF0YTogUmVjb3JkPHN0cmluZywgYW55PlxuICApOiBQcm9taXNlPFdvcmtmbG93U3RlcCB8IG51bGw+IHtcbiAgICBjb25zdCBzb3J0ZWRTdGVwcyA9IFsuLi5zdGVwc10uc29ydCgoYSwgYikgPT4gYS5vcmRlciAtIGIub3JkZXIpO1xuXG4gICAgZm9yIChjb25zdCBzdGVwIG9mIHNvcnRlZFN0ZXBzKSB7XG4gICAgICAvLyBDaGVjayBza2lwIGNvbmRpdGlvbnNcbiAgICAgIGlmIChzdGVwLnNraXBDb25kaXRpb25zICYmIHN0ZXAuc2tpcENvbmRpdGlvbnMubGVuZ3RoID4gMCkge1xuICAgICAgICBjb25zdCBzaG91bGRTa2lwID0gQ29uZGl0aW9uRXZhbHVhdG9yLmV2YWx1YXRlQ29uZGl0aW9ucyhzdGVwLnNraXBDb25kaXRpb25zLCBlbnRpdHlEYXRhKTtcbiAgICAgICAgaWYgKHNob3VsZFNraXApIGNvbnRpbnVlO1xuICAgICAgfVxuXG4gICAgICAvLyBDaGVjayBzdGVwIGNvbmRpdGlvbnNcbiAgICAgIGlmIChzdGVwLmNvbmRpdGlvbnMgJiYgc3RlcC5jb25kaXRpb25zLmxlbmd0aCA+IDApIHtcbiAgICAgICAgY29uc3QgbWVldHNDb25kaXRpb25zID0gQ29uZGl0aW9uRXZhbHVhdG9yLmV2YWx1YXRlQ29uZGl0aW9ucyhzdGVwLmNvbmRpdGlvbnMsIGVudGl0eURhdGEpO1xuICAgICAgICBpZiAoIW1lZXRzQ29uZGl0aW9ucykgY29udGludWU7XG4gICAgICB9XG5cbiAgICAgIHJldHVybiBzdGVwO1xuICAgIH1cblxuICAgIHJldHVybiBudWxsO1xuICB9XG5cbiAgLyoqXG4gICAqIEZpbmQgbmV4dCBhcHBsaWNhYmxlIHN0ZXBcbiAgICovXG4gIHByaXZhdGUgYXN5bmMgZmluZE5leHRTdGVwKFxuICAgIGRlZmluaXRpb246IFdvcmtmbG93RGVmaW5pdGlvbixcbiAgICBpbnN0YW5jZTogV29ya2Zsb3dJbnN0YW5jZSxcbiAgICBjb250ZXh0OiBPcmdhbml6YXRpb25Db250ZXh0XG4gICk6IFByb21pc2U8V29ya2Zsb3dTdGVwIHwgbnVsbD4ge1xuICAgIGNvbnN0IHJlbWFpbmluZ1N0ZXBzID0gZGVmaW5pdGlvbi5zdGVwc1xuICAgICAgLmZpbHRlcihzID0+ICFpbnN0YW5jZS5jb21wbGV0ZWRTdGVwcy5pbmNsdWRlcyhzLmlkKSlcbiAgICAgIC5zb3J0KChhLCBiKSA9PiBhLm9yZGVyIC0gYi5vcmRlcik7XG5cbiAgICBmb3IgKGNvbnN0IHN0ZXAgb2YgcmVtYWluaW5nU3RlcHMpIHtcbiAgICAgIC8vIENoZWNrIHNraXAgY29uZGl0aW9uc1xuICAgICAgaWYgKHN0ZXAuc2tpcENvbmRpdGlvbnMgJiYgc3RlcC5za2lwQ29uZGl0aW9ucy5sZW5ndGggPiAwKSB7XG4gICAgICAgIGNvbnN0IHNob3VsZFNraXAgPSBDb25kaXRpb25FdmFsdWF0b3IuZXZhbHVhdGVDb25kaXRpb25zKHN0ZXAuc2tpcENvbmRpdGlvbnMsIGluc3RhbmNlLmVudGl0eURhdGEpO1xuICAgICAgICBpZiAoc2hvdWxkU2tpcCkgY29udGludWU7XG4gICAgICB9XG5cbiAgICAgIC8vIENoZWNrIHN0ZXAgY29uZGl0aW9uc1xuICAgICAgaWYgKHN0ZXAuY29uZGl0aW9ucyAmJiBzdGVwLmNvbmRpdGlvbnMubGVuZ3RoID4gMCkge1xuICAgICAgICBjb25zdCBtZWV0c0NvbmRpdGlvbnMgPSBDb25kaXRpb25FdmFsdWF0b3IuZXZhbHVhdGVDb25kaXRpb25zKHN0ZXAuY29uZGl0aW9ucywgaW5zdGFuY2UuZW50aXR5RGF0YSk7XG4gICAgICAgIGlmICghbWVldHNDb25kaXRpb25zKSBjb250aW51ZTtcbiAgICAgIH1cblxuICAgICAgLy8gQ2hlY2sgYXV0by1hcHByb3ZhbCBydWxlc1xuICAgICAgaWYgKHN0ZXAuYXV0b0FwcHJvdmFsUnVsZXMgJiYgc3RlcC5hdXRvQXBwcm92YWxSdWxlcy5sZW5ndGggPiAwKSB7XG4gICAgICAgIGZvciAoY29uc3QgcnVsZSBvZiBzdGVwLmF1dG9BcHByb3ZhbFJ1bGVzKSB7XG4gICAgICAgICAgY29uc3QgbWF0Y2hlcyA9IENvbmRpdGlvbkV2YWx1YXRvci5ldmFsdWF0ZUNvbmRpdGlvbihydWxlLmNvbmRpdGlvbiwgaW5zdGFuY2UuZW50aXR5RGF0YSk7XG4gICAgICAgICAgaWYgKG1hdGNoZXMpIHtcbiAgICAgICAgICAgIGlmIChydWxlLmFjdGlvbiA9PT0gJ1NLSVAnKSB7XG4gICAgICAgICAgICAgIGluc3RhbmNlLmNvbXBsZXRlZFN0ZXBzLnB1c2goc3RlcC5pZCk7XG4gICAgICAgICAgICAgIGNvbnRpbnVlO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgLy8gQXV0by1hcHByb3ZlIHdvdWxkIGJlIGhhbmRsZWQgaGVyZVxuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICByZXR1cm4gc3RlcDtcbiAgICB9XG5cbiAgICByZXR1cm4gbnVsbDtcbiAgfVxuXG4gIC8qKlxuICAgKiBTZW5kIG5vdGlmaWNhdGlvbnMgZm9yIHN0ZXBcbiAgICovXG4gIHByaXZhdGUgYXN5bmMgc2VuZFN0ZXBOb3RpZmljYXRpb25zKFxuICAgIGluc3RhbmNlOiBXb3JrZmxvd0luc3RhbmNlLFxuICAgIHN0ZXA6IFdvcmtmbG93U3RlcCxcbiAgICBldmVudDogJ1NVQk1JVFRFRCcgfCAnQVBQUk9WRUQnIHwgJ1JFSkVDVEVEJyB8ICdFU0NBTEFURUQnIHwgJ1JFTUlOREVSJyB8ICdFWFBJUkVEJyxcbiAgICBjb250ZXh0OiBPcmdhbml6YXRpb25Db250ZXh0XG4gICk6IFByb21pc2U8dm9pZD4ge1xuICAgIGlmICghdGhpcy5vcHRpb25zLmVuYWJsZU5vdGlmaWNhdGlvbnMgfHwgIXRoaXMuZGVwcy5zZW5kTm90aWZpY2F0aW9uKSByZXR1cm47XG5cbiAgICBjb25zdCBub3RpZmljYXRpb24gPSBzdGVwLm5vdGlmaWNhdGlvbnMuZmluZChuID0+IG4uZXZlbnQgPT09IGV2ZW50KTtcbiAgICBpZiAoIW5vdGlmaWNhdGlvbikgcmV0dXJuO1xuXG4gICAgY29uc3Qgbm90aWZpY2F0aW9uRGF0YSA9IHtcbiAgICAgIGluc3RhbmNlSWQ6IGluc3RhbmNlLmlkLFxuICAgICAgd29ya2Zsb3dUeXBlOiBpbnN0YW5jZS53b3JrZmxvd1R5cGUsXG4gICAgICBlbnRpdHlUeXBlOiBpbnN0YW5jZS5lbnRpdHlUeXBlLFxuICAgICAgcmVxdWVzdGVyTmFtZTogaW5zdGFuY2UucmVxdWVzdGVyTmFtZSxcbiAgICAgIHN0ZXBOYW1lOiBzdGVwLm5hbWUsXG4gICAgICBldmVudCxcbiAgICB9O1xuXG4gICAgZm9yIChjb25zdCByZWNpcGllbnQgb2Ygbm90aWZpY2F0aW9uLnJlY2lwaWVudHMpIHtcbiAgICAgIGxldCB1c2VySWRzOiBzdHJpbmdbXSA9IFtdO1xuXG4gICAgICBzd2l0Y2ggKHJlY2lwaWVudCkge1xuICAgICAgICBjYXNlICdSRVFVRVNURVInOlxuICAgICAgICAgIHVzZXJJZHMgPSBbaW5zdGFuY2UucmVxdWVzdGVySWRdO1xuICAgICAgICAgIGJyZWFrO1xuICAgICAgICBjYXNlICdBUFBST1ZFUic6XG4gICAgICAgICAgdXNlcklkcyA9IGluc3RhbmNlLnBlbmRpbmdBcHByb3ZlcnMubWFwKGEgPT4gYS51c2VySWQpO1xuICAgICAgICAgIGJyZWFrO1xuICAgICAgICBjYXNlICdORVhUX0FQUFJPVkVSJzpcbiAgICAgICAgICB1c2VySWRzID0gaW5zdGFuY2UucGVuZGluZ0FwcHJvdmVycy5tYXAoYSA9PiBhLnVzZXJJZCk7XG4gICAgICAgICAgYnJlYWs7XG4gICAgICAgIGNhc2UgJ0hSJzpcbiAgICAgICAgICBjb25zdCBoclVzZXJzID0gYXdhaXQgdGhpcy5kZXBzLmdldEhSVXNlcnMoaW5zdGFuY2UuY29tcGFueUlkKTtcbiAgICAgICAgICB1c2VySWRzID0gaHJVc2Vycy5tYXAodSA9PiB1LmlkKTtcbiAgICAgICAgICBicmVhaztcbiAgICAgICAgY2FzZSAnTUFOQUdFUic6XG4gICAgICAgICAgY29uc3QgbWFuYWdlciA9IGF3YWl0IHRoaXMuZGVwcy5nZXRNYW5hZ2VyKGluc3RhbmNlLnJlcXVlc3RlcklkLCAxKTtcbiAgICAgICAgICBpZiAobWFuYWdlcikgdXNlcklkcyA9IFttYW5hZ2VyLmlkXTtcbiAgICAgICAgICBicmVhaztcbiAgICAgIH1cblxuICAgICAgZm9yIChjb25zdCB1c2VySWQgb2YgdXNlcklkcykge1xuICAgICAgICBmb3IgKGNvbnN0IGNoYW5uZWwgb2Ygbm90aWZpY2F0aW9uLmNoYW5uZWxzKSB7XG4gICAgICAgICAgYXdhaXQgdGhpcy5kZXBzLnNlbmROb3RpZmljYXRpb24oXG4gICAgICAgICAgICB1c2VySWQsXG4gICAgICAgICAgICBjaGFubmVsLFxuICAgICAgICAgICAgbm90aWZpY2F0aW9uLnRlbXBsYXRlIHx8IGB3b3JrZmxvd18ke2V2ZW50LnRvTG93ZXJDYXNlKCl9YCxcbiAgICAgICAgICAgIG5vdGlmaWNhdGlvbkRhdGFcbiAgICAgICAgICApO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgLyoqXG4gICAqIEVtaXQgd29ya2Zsb3cgZXZlbnRcbiAgICovXG4gIHByaXZhdGUgZW1pdEV2ZW50KFxuICAgIHR5cGU6IFdvcmtmbG93RXZlbnRbJ3R5cGUnXSxcbiAgICBpbnN0YW5jZTogV29ya2Zsb3dJbnN0YW5jZSxcbiAgICBkYXRhOiBSZWNvcmQ8c3RyaW5nLCBhbnk+XG4gICk6IHZvaWQge1xuICAgIGlmICghdGhpcy5vcHRpb25zLmVuYWJsZUV2ZW50cykgcmV0dXJuO1xuXG4gICAgY29uc3QgZXZlbnQ6IFdvcmtmbG93RXZlbnQgPSB7XG4gICAgICB0eXBlLFxuICAgICAgaW5zdGFuY2VJZDogaW5zdGFuY2UuaWQsXG4gICAgICB3b3JrZmxvd1R5cGU6IGluc3RhbmNlLndvcmtmbG93VHlwZSxcbiAgICAgIHRpbWVzdGFtcDogbmV3IERhdGUoKSxcbiAgICAgIGRhdGEsXG4gICAgfTtcblxuICAgIHRoaXMuZW1pdCh0eXBlLCBldmVudCk7XG4gIH1cblxuICAvKipcbiAgICogR2V0IHdvcmtmbG93IGluc3RhbmNlIGJ5IElEXG4gICAqL1xuICBhc3luYyBnZXRXb3JrZmxvdyhpbnN0YW5jZUlkOiBzdHJpbmcpOiBQcm9taXNlPFdvcmtmbG93SW5zdGFuY2UgfCBudWxsPiB7XG4gICAgcmV0dXJuIHRoaXMuZGVwcy5nZXRXb3JrZmxvd0luc3RhbmNlKGluc3RhbmNlSWQpO1xuICB9XG5cbiAgLyoqXG4gICAqIFdpdGhkcmF3IGEgd29ya2Zsb3cgKGJ5IHJlcXVlc3RlcilcbiAgICovXG4gIGFzeW5jIHdpdGhkcmF3V29ya2Zsb3coaW5zdGFuY2VJZDogc3RyaW5nLCByZXF1ZXN0ZXJJZDogc3RyaW5nKTogUHJvbWlzZTxXb3JrZmxvd1Jlc3VsdD4ge1xuICAgIGNvbnN0IGluc3RhbmNlID0gYXdhaXQgdGhpcy5kZXBzLmdldFdvcmtmbG93SW5zdGFuY2UoaW5zdGFuY2VJZCk7XG4gICAgaWYgKCFpbnN0YW5jZSkge1xuICAgICAgcmV0dXJuIHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiAnV29ya2Zsb3cgaW5zdGFuY2Ugbm90IGZvdW5kJyB9O1xuICAgIH1cblxuICAgIGlmIChpbnN0YW5jZS5yZXF1ZXN0ZXJJZCAhPT0gcmVxdWVzdGVySWQpIHtcbiAgICAgIHJldHVybiB7IHN1Y2Nlc3M6IGZhbHNlLCBlcnJvcjogJ09ubHkgdGhlIHJlcXVlc3RlciBjYW4gd2l0aGRyYXcgdGhpcyB3b3JrZmxvdycgfTtcbiAgICB9XG5cbiAgICBpZiAoIVsnUEVORElORycsICdJTl9QUk9HUkVTUycsICdPTl9IT0xEJ10uaW5jbHVkZXMoaW5zdGFuY2Uuc3RhdHVzKSkge1xuICAgICAgcmV0dXJuIHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiAnV29ya2Zsb3cgY2Fubm90IGJlIHdpdGhkcmF3biBpbiBjdXJyZW50IHN0YXR1cycgfTtcbiAgICB9XG5cbiAgICBpbnN0YW5jZS5zdGF0dXMgPSAnQ0FOQ0VMTEVEJztcbiAgICBpbnN0YW5jZS5jb21wbGV0ZWRBdCA9IG5ldyBEYXRlKCk7XG4gICAgaW5zdGFuY2UucGVuZGluZ0FwcHJvdmVycyA9IFtdO1xuXG4gICAgaW5zdGFuY2UuYXBwcm92YWxIaXN0b3J5LnB1c2goe1xuICAgICAgaWQ6IHV1aWR2NCgpLFxuICAgICAgc3RlcElkOiBpbnN0YW5jZS5jdXJyZW50U3RlcElkLFxuICAgICAgc3RlcE5hbWU6ICdXaXRoZHJhd2FsJyxcbiAgICAgIGFwcHJvdmVySWQ6IHJlcXVlc3RlcklkLFxuICAgICAgYXBwcm92ZXJOYW1lOiBpbnN0YW5jZS5yZXF1ZXN0ZXJOYW1lLFxuICAgICAgYXBwcm92ZXJSb2xlOiAnUmVxdWVzdGVyJyxcbiAgICAgIGFjdGlvbjogJ0NBTkNFTCcsXG4gICAgICBjb21tZW50czogJ1dpdGhkcmF3biBieSByZXF1ZXN0ZXInLFxuICAgICAgdGltZXN0YW1wOiBuZXcgRGF0ZSgpLFxuICAgIH0pO1xuXG4gICAgaWYgKHRoaXMub3B0aW9ucy5hdXRvU2F2ZSkge1xuICAgICAgYXdhaXQgdGhpcy5kZXBzLnNhdmVXb3JrZmxvd0luc3RhbmNlKGluc3RhbmNlKTtcbiAgICB9XG5cbiAgICB0aGlzLmVtaXRFdmVudCgnV09SS0ZMT1dfQ0FOQ0VMTEVEJywgaW5zdGFuY2UsIHsgd2l0aGRyYXduQnk6IHJlcXVlc3RlcklkIH0pO1xuXG4gICAgcmV0dXJuIHsgc3VjY2VzczogdHJ1ZSwgaW5zdGFuY2UgfTtcbiAgfVxufVxuXG5leHBvcnQgZGVmYXVsdCBXb3JrZmxvd0VuZ2luZTtcbiJdfQ==