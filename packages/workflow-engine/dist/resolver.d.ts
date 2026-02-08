/**
 * Approver Resolver
 * Resolves approvers based on configuration and organizational hierarchy
 */
import { ApproverConfig, PendingApprover, WorkflowStep } from './types';
export interface UserInfo {
    id: string;
    name: string;
    email: string;
    role?: string;
    departmentId?: string;
    managerId?: string;
}
export interface OrganizationContext {
    companyId: string;
    requesterId: string;
    requesterDepartmentId?: string;
}
export interface ApproverResolverDependencies {
    getUserById: (userId: string) => Promise<UserInfo | null>;
    getUsersByRole: (roleId: string, companyId: string) => Promise<UserInfo[]>;
    getDepartmentHead: (departmentId: string) => Promise<UserInfo | null>;
    getManager: (userId: string, level: number) => Promise<UserInfo | null>;
    getHRUsers: (companyId: string) => Promise<UserInfo[]>;
    getFinanceUsers: (companyId: string) => Promise<UserInfo[]>;
    isUserAvailable: (userId: string) => Promise<boolean>;
    customResolver?: (config: ApproverConfig, context: OrganizationContext) => Promise<UserInfo[]>;
}
export declare class ApproverResolver {
    private deps;
    constructor(deps: ApproverResolverDependencies);
    /**
     * Resolve approvers for a workflow step
     */
    resolveStepApprovers(step: WorkflowStep, context: OrganizationContext): Promise<PendingApprover[]>;
    /**
     * Resolve a single approver configuration
     */
    resolveApprover(config: ApproverConfig, context: OrganizationContext): Promise<UserInfo[]>;
    /**
     * Resolve escalation approver
     */
    resolveEscalationApprover(config: ApproverConfig, context: OrganizationContext, currentLevel: number): Promise<UserInfo | null>;
    /**
     * Remove duplicate approvers (same user in same step)
     */
    private deduplicateApprovers;
    /**
     * Check if a user can approve a specific step
     */
    canUserApprove(userId: string, step: WorkflowStep, context: OrganizationContext): Promise<boolean>;
    /**
     * Get delegation candidates for a step
     */
    getDelegationCandidates(step: WorkflowStep, context: OrganizationContext, excludeUserId: string): Promise<UserInfo[]>;
}
export default ApproverResolver;
