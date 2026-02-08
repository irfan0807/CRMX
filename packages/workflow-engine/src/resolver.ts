/**
 * Approver Resolver
 * Resolves approvers based on configuration and organizational hierarchy
 */

import { 
  ApproverConfig, 
  ApproverType, 
  PendingApprover,
  WorkflowStep,
} from './types';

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
  // Get user by ID
  getUserById: (userId: string) => Promise<UserInfo | null>;
  
  // Get users by role
  getUsersByRole: (roleId: string, companyId: string) => Promise<UserInfo[]>;
  
  // Get department head
  getDepartmentHead: (departmentId: string) => Promise<UserInfo | null>;
  
  // Get reporting manager (with level for skip-level)
  getManager: (userId: string, level: number) => Promise<UserInfo | null>;
  
  // Get HR users for company
  getHRUsers: (companyId: string) => Promise<UserInfo[]>;
  
  // Get Finance users for company
  getFinanceUsers: (companyId: string) => Promise<UserInfo[]>;
  
  // Check if user is available (not on leave, active)
  isUserAvailable: (userId: string) => Promise<boolean>;
  
  // Custom resolver for CUSTOM approver type
  customResolver?: (config: ApproverConfig, context: OrganizationContext) => Promise<UserInfo[]>;
}

export class ApproverResolver {
  constructor(private deps: ApproverResolverDependencies) {}

  /**
   * Resolve approvers for a workflow step
   */
  async resolveStepApprovers(
    step: WorkflowStep,
    context: OrganizationContext
  ): Promise<PendingApprover[]> {
    const allApprovers: PendingApprover[] = [];

    for (const approverConfig of step.approvers) {
      const resolvedApprovers = await this.resolveApprover(approverConfig, context);
      
      for (const user of resolvedApprovers) {
        // Check availability
        const isAvailable = await this.deps.isUserAvailable(user.id);
        
        if (isAvailable) {
          allApprovers.push({
            userId: user.id,
            userName: user.name,
            userEmail: user.email,
            stepId: step.id,
            stepName: step.name,
            assignedAt: new Date(),
            dueAt: step.slaHours ? new Date(Date.now() + step.slaHours * 60 * 60 * 1000) : undefined,
            reminderSent: false,
            escalationLevel: 0,
          });
        } else if (approverConfig.fallback) {
          // Try fallback approver
          const fallbackApprovers = await this.resolveApprover(approverConfig.fallback, context);
          for (const fallbackUser of fallbackApprovers) {
            if (await this.deps.isUserAvailable(fallbackUser.id)) {
              allApprovers.push({
                userId: fallbackUser.id,
                userName: fallbackUser.name,
                userEmail: fallbackUser.email,
                stepId: step.id,
                stepName: step.name,
                assignedAt: new Date(),
                dueAt: step.slaHours ? new Date(Date.now() + step.slaHours * 60 * 60 * 1000) : undefined,
                reminderSent: false,
                escalationLevel: 0,
              });
            }
          }
        }
      }
    }

    // Remove duplicates
    return this.deduplicateApprovers(allApprovers);
  }

  /**
   * Resolve a single approver configuration
   */
  async resolveApprover(
    config: ApproverConfig,
    context: OrganizationContext
  ): Promise<UserInfo[]> {
    switch (config.type) {
      case 'USER':
        if (!config.value) return [];
        const user = await this.deps.getUserById(config.value);
        return user ? [user] : [];

      case 'ROLE':
        if (!config.value) return [];
        return this.deps.getUsersByRole(config.value, context.companyId);

      case 'DEPARTMENT_HEAD':
        if (!context.requesterDepartmentId) return [];
        const deptHead = await this.deps.getDepartmentHead(context.requesterDepartmentId);
        return deptHead ? [deptHead] : [];

      case 'REPORTING_MANAGER':
        const manager = await this.deps.getManager(context.requesterId, 1);
        return manager ? [manager] : [];

      case 'SKIP_LEVEL_MANAGER':
        const level = config.level || 2;
        const skipManager = await this.deps.getManager(context.requesterId, level);
        return skipManager ? [skipManager] : [];

      case 'HR':
        return this.deps.getHRUsers(context.companyId);

      case 'FINANCE':
        return this.deps.getFinanceUsers(context.companyId);

      case 'CUSTOM':
        if (this.deps.customResolver) {
          return this.deps.customResolver(config, context);
        }
        return [];

      default:
        return [];
    }
  }

  /**
   * Resolve escalation approver
   */
  async resolveEscalationApprover(
    config: ApproverConfig,
    context: OrganizationContext,
    currentLevel: number
  ): Promise<UserInfo | null> {
    // For manager types, increase the level
    if (config.type === 'SKIP_LEVEL_MANAGER' || config.type === 'REPORTING_MANAGER') {
      const newLevel = (config.level || 1) + currentLevel;
      const manager = await this.deps.getManager(context.requesterId, newLevel);
      return manager;
    }

    // For other types, just resolve normally and pick first
    const approvers = await this.resolveApprover(config, context);
    return approvers[0] || null;
  }

  /**
   * Remove duplicate approvers (same user in same step)
   */
  private deduplicateApprovers(approvers: PendingApprover[]): PendingApprover[] {
    const seen = new Set<string>();
    return approvers.filter(approver => {
      const key = `${approver.userId}-${approver.stepId}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Check if a user can approve a specific step
   */
  async canUserApprove(
    userId: string,
    step: WorkflowStep,
    context: OrganizationContext
  ): Promise<boolean> {
    const approvers = await this.resolveStepApprovers(step, context);
    return approvers.some(a => a.userId === userId);
  }

  /**
   * Get delegation candidates for a step
   */
  async getDelegationCandidates(
    step: WorkflowStep,
    context: OrganizationContext,
    excludeUserId: string
  ): Promise<UserInfo[]> {
    const allCandidates: UserInfo[] = [];

    // Get peers (same role/department)
    for (const config of step.approvers) {
      const users = await this.resolveApprover(config, context);
      allCandidates.push(...users);
    }

    // Filter out the current approver and unavailable users
    const availableCandidates: UserInfo[] = [];
    for (const candidate of allCandidates) {
      if (candidate.id !== excludeUserId && await this.deps.isUserAvailable(candidate.id)) {
        availableCandidates.push(candidate);
      }
    }

    return availableCandidates;
  }
}

export default ApproverResolver;
