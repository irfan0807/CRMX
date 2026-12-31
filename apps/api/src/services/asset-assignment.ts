import { Asset, Employee, Notification, User } from '@super-crm/database';
import { BadRequestError, NotFoundError } from '../middleware/errorHandler';

const WHY_NOT: Record<string, string> = {
  ASSIGNED: 'Asset is already assigned',
  IN_USE: 'Asset is already assigned',
  MAINTENANCE: 'Asset is in maintenance',
  RETIRED: 'Asset is retired',
  LOST: 'Asset is marked as lost',
  DAMAGED: 'Asset is marked as damaged',
};

/** Hands an available asset to someone in the same company and tells them. */
export async function assignAsset(a: { tenantId: string; assetId: string; employeeId: string; assignedBy: string; notes?: string }) {
  const asset = await Asset.findOne({ _id: a.assetId, tenantId: a.tenantId });
  if (!asset) throw new NotFoundError('Asset not found');
  const employee = await Employee.findOne({ _id: a.employeeId, tenantId: a.tenantId, deletedAt: null });
  if (!employee) throw new NotFoundError('Employee not found');

  const now = new Date();
  // Only an available asset can be handed out, even when two people press Assign together.
  const updated = await Asset.findOneAndUpdate(
    { _id: asset._id, tenantId: a.tenantId, status: 'AVAILABLE' },
    {
      assignedToId: employee._id,
      assignedAt: now,
      status: 'ASSIGNED',
      $push: {
        assignmentHistory: {
          employeeId: String(employee._id),
          employeeName: `${employee.firstName} ${employee.lastName}`,
          assignedAt: now.toISOString(),
          assignedBy: a.assignedBy,
          notes: a.notes,
        },
      },
    },
    { new: true },
  ).populate({ path: 'assignedTo', select: 'firstName lastName email' });
  if (!updated) throw new BadRequestError(WHY_NOT[asset.status] || 'Asset is not available');

  const user = await User.findOne({ tenantId: a.tenantId, employeeId: employee._id, deletedAt: null });
  if (user) {
    await Notification.create({
      tenantId: a.tenantId,
      userId: user._id,
      type: 'ASSET_ASSIGNED',
      title: 'Asset Assigned',
      message: `You have been assigned: ${asset.name} (${asset.assetTag})`,
      data: { entityType: 'asset', entityId: asset._id, channels: ['in_app', 'email'] },
    });
  }
  return updated;
}
