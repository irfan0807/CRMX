import dayjs from 'dayjs';
import { db } from '../config/database';
import { ConflictError, NotFoundError } from '../middleware/errorHandler';

/** Which yearly balance a leave request counts against. */
export const balanceKey = (leave: any) => ({
  employeeId: leave.employeeId,
  leaveTypeId: leave.leaveTypeId,
  year: dayjs(leave.startDate).year(),
});

/**
 * Approves or rejects a pending leave request and moves the balance with it. The caller has
 * already checked that this person may decide it.
 */
export async function applyLeaveDecision(a: {
  tenantId: string; leaveId: unknown; decision: 'APPROVED' | 'REJECTED'; approverId: string; comment?: string;
}) {
  const leave = await db.LeaveRequest.findOne({ _id: a.leaveId as any, tenantId: a.tenantId });
  if (!leave) throw new NotFoundError('Leave request not found');

  // Only one decision wins, even when two approvers click at the same moment.
  const updated = await db.LeaveRequest.findOneAndUpdate(
    { _id: leave._id, tenantId: a.tenantId, status: 'PENDING' },
    { status: a.decision, approverId: a.approverId, approverComment: a.comment, approvedAt: new Date() },
    { new: true },
  ).populate('leaveTypeId');
  if (!updated) throw new ConflictError(`This request was already ${String(leave.status).toLowerCase()}`);

  const days = Number(leave.totalDays);
  await db.LeaveBalance.updateOne(
    balanceKey(leave),
    { $inc: a.decision === 'APPROVED' ? { used: days, pending: -days } : { pending: -days } },
  );
  return updated;
}
