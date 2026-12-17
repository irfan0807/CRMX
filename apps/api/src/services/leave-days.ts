import { db } from '../config/database';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar date (UTC midnight) as YYYY-MM-DD. Leave and holiday dates are stored at UTC midnight. */
export const ymd = (d: Date | string) => new Date(d).toISOString().slice(0, 10);

/** Weekend days for a tenant: Saturday and Sunday for a 5-day week, Sunday only for a 6-day week. */
async function weekendDays(tenantId: any): Promise<Set<number>> {
  const config: any = await db.PayrollConfig.findOne({ tenantId }).select('workingDaysPerWeek').lean();
  const perWeek = Number(config?.workingDaysPerWeek || 5);
  if (perWeek >= 7) return new Set();
  if (perWeek === 6) return new Set([0]);
  return new Set([0, 6]);
}

/** Holiday dates (YYYY-MM-DD) that apply to an employee between two dates. */
export async function holidaySet(tenantId: any, start: Date, end: Date, employee?: any): Promise<Set<string>> {
  const holidays: any[] = await db.Holiday.find({
    tenantId,
    date: { $gte: new Date(ymd(start)), $lte: new Date(ymd(end) + 'T23:59:59Z') },
    type: { $in: ['PUBLIC', 'COMPANY', 'REGIONAL'] },
  }).lean();
  const out = new Set<string>();
  for (const h of holidays) {
    const locs: string[] = h.applicableLocations || [];
    const depts: string[] = (h.applicableDepartments || []).map(String);
    if (employee && locs.length && !locs.includes(employee.locationId)) continue;
    if (employee && depts.length && !depts.includes(String(employee.departmentId))) continue;
    out.add(ymd(h.date));
  }
  return out;
}

/**
 * Leave days between two dates, inclusive: working days only, skipping the
 * tenant's weekend and the holidays that apply to the employee.
 */
export async function countLeaveDays(tenantId: any, start: Date, end: Date, employee?: any): Promise<number> {
  const weekend = await weekendDays(tenantId);
  const holidays = await holidaySet(tenantId, start, end, employee);
  let count = 0;
  for (let t = new Date(ymd(start)).getTime(); t <= new Date(ymd(end)).getTime(); t += DAY_MS) {
    const d = new Date(t);
    if (weekend.has(d.getUTCDay())) continue;
    if (holidays.has(ymd(d))) continue;
    count++;
  }
  return count;
}

/**
 * Returns the employee's balance for a leave type and year, creating it from
 * the leave type's yearly allowance when none exists. Someone who joined during
 * the year gets the allowance for the months left, rounded to the half day.
 */
export async function ensureBalance(tenantId: any, employee: any, leaveType: any, year: number) {
  const existing = await db.LeaveBalance.findOne({ employeeId: employee._id, leaveTypeId: leaveType._id, year });
  if (existing) return existing;
  let allocated = Number(leaveType.defaultDays || 0);
  const joined = employee.hireDate ? new Date(employee.hireDate) : null;
  if (joined && joined.getUTCFullYear() === year) {
    const monthsLeft = 12 - joined.getUTCMonth();
    allocated = Math.round((allocated * monthsLeft / 12) * 2) / 2;
  }
  try {
    return await db.LeaveBalance.findOneAndUpdate(
      { employeeId: employee._id, leaveTypeId: leaveType._id, year },
      { $setOnInsert: { tenantId, allocated, used: 0, pending: 0, carryForward: 0 } },
      { upsert: true, new: true },
    );
  } catch (e: any) {
    if (e?.code === 11000) return db.LeaveBalance.findOne({ employeeId: employee._id, leaveTypeId: leaveType._id, year });
    throw e;
  }
}

/** Ids of everyone who reports to an employee, directly or through other managers. */
export async function reportIds(tenantId: any, managerEmployeeId: any): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>([String(managerEmployeeId)]);
  let frontier = [managerEmployeeId];
  while (frontier.length) {
    const rows: any[] = await db.Employee.find({ tenantId, managerId: { $in: frontier }, deletedAt: null }).select('_id').lean();
    frontier = [];
    for (const r of rows) {
      const id = String(r._id);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      frontier.push(r._id);
    }
  }
  return out;
}
