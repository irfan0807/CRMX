import dayjs from 'dayjs';
import { db } from '../config/database';
import { NotFoundError } from '../middleware/errorHandler';

/** Starts a new salary for someone in this company and ends the one before it the day earlier. */
export async function setSalary(a: {
  tenantId: string; employeeId: string; basicSalary: number; effectiveFrom: Date; effectiveTo?: Date | null;
  components?: Record<string, any>[]; currency?: string; reason?: string;
}) {
  const employee = await db.Employee.exists({ _id: a.employeeId, tenantId: a.tenantId });
  if (!employee) throw new NotFoundError('Employee not found');

  await db.SalaryRecord.updateMany(
    {
      tenantId: a.tenantId,
      employeeId: a.employeeId,
      effectiveFrom: { $lte: a.effectiveFrom },
      $or: [{ effectiveTo: null }, { effectiveTo: { $gte: a.effectiveFrom } }],
    },
    { effectiveTo: dayjs(a.effectiveFrom).subtract(1, 'day').toDate(), status: 'SUPERSEDED' },
  );
  const payrollConfig: any = await db.PayrollConfig.findOne({ tenantId: a.tenantId }).select('currency').lean();
  return db.SalaryRecord.create({
    tenantId: a.tenantId,
    employeeId: a.employeeId,
    basicSalary: a.basicSalary,
    currency: a.currency || payrollConfig?.currency || 'INR',
    components: a.components || [],
    effectiveFrom: a.effectiveFrom,
    effectiveTo: a.effectiveTo || null,
    reason: a.reason,
  } as any);
}
