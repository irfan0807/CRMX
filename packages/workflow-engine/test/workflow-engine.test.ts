import { beforeEach, describe, expect, it } from 'vitest';
import { ConditionEvaluator, WorkflowEngine, type WorkflowDefinition, type WorkflowInstance, type WorkflowStep } from '../src';

const people: Record<string, any> = {
  employee: { id: 'employee', name: 'Esha', email: 'e@example.test', departmentId: 'd1', role: 'Employee' },
  manager: { id: 'manager', name: 'Meera', email: 'm@example.test', departmentId: 'd1', role: 'Manager' },
  hr: { id: 'hr', name: 'Harish', email: 'h@example.test', departmentId: 'd2', role: 'HR' },
};

const step = (id: string, order: number, userId: string, over: Partial<WorkflowStep> = {}): WorkflowStep => ({
  id,
  name: id,
  order,
  approvers: [{ type: 'USER', value: userId } as any],
  approvalMode: 'ANY',
  allowedActions: ['APPROVE', 'REJECT'],
  notifications: [],
  ...over,
});

let saved: Map<string, WorkflowInstance>;
let approved: string[];
let rejected: string[];

function engine(steps: WorkflowStep[], over: Partial<WorkflowDefinition> = {}) {
  const definition: WorkflowDefinition = {
    id: 'def', name: 'Leave', type: 'LEAVE_REQUEST', version: 1, isActive: true, companyId: 'c1', steps,
    settings: { allowDelegation: false, allowWithdrawal: true, allowResubmission: false, parallelSteps: false, requireComments: false, requireAttachments: false, enableAuditLog: true },
    createdBy: 'hr', createdAt: new Date(), updatedAt: new Date(), ...over,
  };
  return new WorkflowEngine({
    getUserById: async (id) => people[id] || null,
    getUsersByRole: async () => [],
    getDepartmentHead: async () => null,
    getManager: async () => people.manager,
    getHRUsers: async () => [people.hr],
    getFinanceUsers: async () => [],
    isUserAvailable: async () => true,
    saveWorkflowInstance: async (i) => { saved.set(i.id, i); },
    getWorkflowInstance: async (id) => saved.get(id) || null,
    getWorkflowDefinition: async () => definition,
    getWorkflowDefinitionByType: async () => definition,
    onWorkflowApproved: async (i) => { approved.push(i.entityId); },
    onWorkflowRejected: async (i) => { rejected.push(i.entityId); },
  });
}

const request = { workflowType: 'LEAVE_REQUEST', companyId: 'c1', entityType: 'LEAVE', entityId: 'leave-1', entityData: { days: 3 }, requesterId: 'employee' } as any;

beforeEach(() => {
  saved = new Map();
  approved = [];
  rejected = [];
});

describe('approval steps', () => {
  it('goes from one approver to the next and finishes after the last', async () => {
    const e = engine([step('manager', 1, 'manager'), step('hr', 2, 'hr')]);
    const { instance } = await e.createWorkflow(request);
    expect(instance?.pendingApprovers.map((a) => a.userId)).toEqual(['manager']);

    const first = await e.processApproval('manager', { instanceId: instance!.id, action: 'APPROVE' });
    expect(first.nextStepApprovers?.map((a) => a.userId)).toEqual(['hr']);
    expect(approved).toEqual([]);

    const last = await e.processApproval('hr', { instanceId: instance!.id, action: 'APPROVE' });
    expect(last.instance?.status).toBe('APPROVED');
    expect(approved).toEqual(['leave-1']);
  });

  it('ends at the first rejection', async () => {
    const e = engine([step('manager', 1, 'manager'), step('hr', 2, 'hr')]);
    const { instance } = await e.createWorkflow(request);
    const result = await e.processApproval('manager', { instanceId: instance!.id, action: 'REJECT', comments: 'Busy week' });

    expect(result.instance?.status).toBe('REJECTED');
    expect(rejected).toEqual(['leave-1']);
    const again = await e.processApproval('hr', { instanceId: instance!.id, action: 'APPROVE' });
    expect(again.success).toBe(false);
  });

  it('takes a decision only from someone it is waiting for', async () => {
    const e = engine([step('manager', 1, 'manager')]);
    const { instance } = await e.createWorkflow(request);
    for (const who of ['employee', 'hr']) {
      const result = await e.processApproval(who, { instanceId: instance!.id, action: 'APPROVE' });
      expect(result.success).toBe(false);
    }
    expect(approved).toEqual([]);
  });

  it('waits for everyone when a step needs all of them', async () => {
    const both = step('both', 1, 'manager', { approvalMode: 'ALL', approvers: [{ type: 'USER', value: 'manager' }, { type: 'USER', value: 'hr' }] as any });
    const e = engine([both]);
    const { instance } = await e.createWorkflow(request);
    await e.processApproval('manager', { instanceId: instance!.id, action: 'APPROVE' });
    expect(approved).toEqual([]);
    await e.processApproval('hr', { instanceId: instance!.id, action: 'APPROVE' });
    expect(approved).toEqual(['leave-1']);
  });

  it('does not start a workflow that is switched off', async () => {
    const result = await engine([step('manager', 1, 'manager')], { isActive: false }).createWorkflow(request);
    expect(result).toMatchObject({ success: false });
    expect(saved.size).toBe(0);
  });
});

describe('conditions', () => {
  const check = (operator: any, value: any, data: any = { days: 5, type: 'Sick Leave', employee: { grade: 'B' } }, field = 'days') =>
    ConditionEvaluator.evaluateCondition({ field, operator, value }, data);

  it('compares numbers, text and lists', () => {
    expect(check('GREATER_THAN', 4)).toBe(true);
    expect(check('GREATER_THAN', 5)).toBe(false);
    expect(check('BETWEEN', [1, 5])).toBe(true);
    expect(check('IN', ['A', 'B'], undefined, 'employee.grade')).toBe(true);
    expect(check('CONTAINS', 'sick', undefined, 'type')).toBe(true);
    expect(check('IS_NULL', undefined, undefined, 'employee.missing')).toBe(true);
  });

  it('joins conditions with and / or', () => {
    const conditions: any[] = [
      { field: 'days', operator: 'GREATER_THAN', value: 10 },
      { field: 'type', operator: 'EQUALS', value: 'Sick Leave', logic: 'OR' },
    ];
    expect(ConditionEvaluator.evaluateConditions(conditions, { days: 2, type: 'Sick Leave' })).toBe(true);
    expect(ConditionEvaluator.evaluateConditions(conditions, { days: 2, type: 'Casual' })).toBe(false);
  });

  it('points out a condition that cannot work', () => {
    expect(ConditionEvaluator.validateCondition({ field: 'days', operator: 'BETWEEN', value: 3 })).not.toHaveLength(0);
    expect(ConditionEvaluator.validateCondition({ field: 'days', operator: 'EQUALS', value: 3 })).toHaveLength(0);
  });
});
