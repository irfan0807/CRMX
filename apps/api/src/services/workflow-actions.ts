import { isValidObjectId } from 'mongoose';
import { Asset, Employee, LeaveRequest, SalaryRecord, User } from '@super-crm/database';
import { grantsPermission } from '../middleware/auth';
import { BadRequestError, ForbiddenError } from '../middleware/errorHandler';
import { reportIds } from './leave-days';
import { applyLeaveDecision } from './leave-decision';
import { assignAsset } from './asset-assignment';
import { setSalary } from './salary';

/**
 * Approval workflows that change something when they finish. An approval only counts towards the
 * change when the approver could have made that change directly, isn't the person who asked, and
 * isn't the person who benefits. These checks run when the workflow is created, and again when it
 * finishes, because roles and records can change in between.
 */
interface Person { id: string; employeeId?: string; permissions: string[] }

export interface WorkflowLike {
  type: string; title: string; tenantId: unknown; initiatorId: unknown;
  entityId?: string; data?: Record<string, any>;
}

const ACTING_TYPES = ['LEAVE_REQUEST', 'SALARY_CHANGE', 'ASSET_REQUEST'];

const can = (p: Person, permission: string) =>
  p.permissions.includes('*') || p.permissions.includes('admin:*') || grantsPermission(p.permissions, permission);

/** Active accounts of this company, by id. */
export async function peopleById(tenantId: string, ids: string[]): Promise<Map<string, Person>> {
  const valid = [...new Set(ids)].filter((id) => isValidObjectId(id));
  const users: any[] = await User.find({ _id: { $in: valid }, tenantId, status: 'ACTIVE', deletedAt: null }).populate('role').lean();
  return new Map(users.map((u) => [String(u._id), {
    id: String(u._id), employeeId: u.employeeId ? String(u.employeeId) : undefined, permissions: u.role?.permissions || [],
  }]));
}

async function employeeOf(tenantId: string, id: unknown, label: string) {
  if (!isValidObjectId(id)) throw new BadRequestError(`${label} not found`);
  const employee = await Employee.findOne({ _id: id as any, tenantId, deletedAt: null }).select('_id managerId').lean();
  if (!employee) throw new BadRequestError(`${label} not found`);
  return String(employee._id);
}

/** What the workflow will change, checked against this company's records. Null when it changes nothing. */
async function target(w: WorkflowLike) {
  const tenantId = String(w.tenantId);
  const data = w.data || {};
  switch (w.type) {
    case 'LEAVE_REQUEST': {
      if (!w.entityId) return null; // a free-text request with no leave record behind it
      const leave = isValidObjectId(w.entityId) ? await LeaveRequest.findOne({ _id: w.entityId, tenantId }).lean() : null;
      if (!leave) throw new BadRequestError('Leave request not found');
      if (leave.status !== 'PENDING') throw new BadRequestError(`This leave request was already ${String(leave.status).toLowerCase()}`);
      return { employeeId: String(leave.employeeId) };
    }
    case 'SALARY_CHANGE': {
      if (data.employeeId === undefined && data.newSalary === undefined) return null;
      const salary = Number(data.newSalary);
      if (!Number.isFinite(salary) || salary <= 0) throw new BadRequestError('newSalary must be a positive amount');
      return { employeeId: await employeeOf(tenantId, data.employeeId, 'Employee') };
    }
    case 'ASSET_REQUEST': {
      if (!data.assetId) return null;
      const asset = isValidObjectId(data.assetId) ? await Asset.findOne({ _id: data.assetId, tenantId }).select('status').lean() : null;
      if (!asset) throw new BadRequestError('Asset not found');
      if (asset.status !== 'AVAILABLE') throw new BadRequestError('This asset is not available');
      return { employeeId: await employeeOf(tenantId, data.employeeId, 'Employee') };
    }
    default:
      return null;
  }
}

async function mayDecide(w: WorkflowLike, employeeId: string, p: Person): Promise<boolean> {
  if (p.id === String(w.initiatorId) || p.employeeId === employeeId) return false;
  if (w.type === 'SALARY_CHANGE') return can(p, 'payroll:manage');
  if (w.type === 'ASSET_REQUEST') return can(p, 'assets:manage');
  // Leave: HR and admins for everyone, a manager for their own team.
  if (can(p, 'leaves:manage')) return true;
  return can(p, 'leaves:approve') && Boolean(p.employeeId) && (await reportIds(w.tenantId, p.employeeId)).includes(employeeId);
}

const WHO: Record<string, string> = {
  LEAVE_REQUEST: "the employee's manager or HR",
  SALARY_CHANGE: 'someone who manages payroll',
  ASSET_REQUEST: 'someone who manages assets',
};

/** Checks a new workflow: real approvers from this company, and one who may make the change. */
export async function assertWorkflowAllowed(w: WorkflowLike, approverIds: string[], initiator: Person) {
  const people = await peopleById(String(w.tenantId), approverIds);
  if (approverIds.some((id) => !people.has(id))) throw new BadRequestError('Approver not found');
  if (w.type !== 'CUSTOM' && approverIds.includes(initiator.id)) throw new BadRequestError("You can't approve your own request");

  const t = await target(w);
  if (!t) return;
  // Asking on someone else's behalf is for the people who look after them.
  if (initiator.employeeId !== t.employeeId) {
    const looksAfter = can(initiator, 'employees:update') || can(initiator, 'payroll:manage') || can(initiator, 'assets:manage')
      || (initiator.employeeId && (await reportIds(w.tenantId, initiator.employeeId)).includes(t.employeeId));
    if (!looksAfter) throw new ForbiddenError('You can only ask for this for yourself or your team');
  }
  for (const p of people.values()) if (await mayDecide(w, t.employeeId, p)) return;
  throw new BadRequestError(`One approver must be ${WHO[w.type]}`);
}

/** Checked before the last approval is recorded: the people who approved may make this change. */
export async function assertApprovalsCount(w: WorkflowLike, approvedBy: string[]) {
  if (!ACTING_TYPES.includes(w.type)) return;
  const t = await target(w);
  if (!t) return;
  const people = await peopleById(String(w.tenantId), approvedBy);
  for (const p of people.values()) if (await mayDecide(w, t.employeeId, p)) return;
  throw new ForbiddenError(`This needs the approval of ${WHO[w.type]}`);
}

/** Makes the change once a workflow is fully approved. */
export async function runWorkflowAction(w: WorkflowLike, approverId: string, comment?: string) {
  const tenantId = String(w.tenantId);
  const data = w.data || {};
  if (w.type === 'LEAVE_REQUEST' && w.entityId) {
    await applyLeaveDecision({ tenantId, leaveId: w.entityId, decision: 'APPROVED', approverId, comment });
  } else if (w.type === 'SALARY_CHANGE' && data.employeeId) {
    // The new basic pay starts today; allowances and fixed deductions carry on as they were.
    const current: any = await SalaryRecord.findOne({ tenantId, employeeId: data.employeeId, status: 'ACTIVE' }).sort({ effectiveFrom: -1 }).lean();
    await setSalary({
      tenantId,
      employeeId: String(data.employeeId),
      basicSalary: Number(data.newSalary),
      components: current?.components,
      currency: current?.currency,
      effectiveFrom: new Date(new Date().toISOString().slice(0, 10)),
      reason: `Approved via workflow: ${w.title}`,
    });
  } else if (w.type === 'ASSET_REQUEST' && data.assetId) {
    await assignAsset({ tenantId, assetId: String(data.assetId), employeeId: String(data.employeeId), assignedBy: approverId, notes: w.title });
  }
}
