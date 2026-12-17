import { db } from '../config/database';

const DAY_MS = 24 * 60 * 60 * 1000;
const ymd = (d: Date | string) => new Date(d).toISOString().slice(0, 10);

/**
 * Monthly professional tax for India, by the state of the office, from the
 * employee's location or city. These are the common slabs; check them against
 * the state rules before relying on them, and override per tenant in
 * PayrollConfig.statutory.professionalTax when they change.
 */
const CITY_STATE: Record<string, string> = {
  bengaluru: 'KA', bangalore: 'KA', mysuru: 'KA', mysore: 'KA',
  mumbai: 'MH', pune: 'MH', nagpur: 'MH', thane: 'MH',
  hyderabad: 'TG', secunderabad: 'TG',
  chennai: 'TN', coimbatore: 'TN',
  kolkata: 'WB',
  ahmedabad: 'GJ', surat: 'GJ', vadodara: 'GJ',
  gurugram: 'HR', gurgaon: 'HR', delhi: 'DL', 'new delhi': 'DL', noida: 'UP',
};
export function professionalTax(state: string | undefined, gross: number, month: number): number {
  switch (state) {
    case 'KA': return gross >= 25000 ? 200 : 0;
    case 'MH': return gross > 10000 ? (month === 2 ? 300 : 200) : gross > 7500 ? 175 : 0;
    case 'TG': return gross > 20000 ? 200 : gross > 15000 ? 150 : 0;
    case 'TN': return gross > 75000 ? 208 : gross > 45000 ? 171 : 0;
    case 'WB': return gross > 40000 ? 200 : gross > 25000 ? 150 : gross > 15000 ? 130 : gross > 10000 ? 110 : 0;
    case 'GJ': return gross >= 12000 ? 200 : 0;
    default: return 0;
  }
}
export function stateOf(employee: any): string | undefined {
  const candidates = [employee.locationId, employee.workLocationId, employee.currentAddress?.city, employee.currentAddress?.state];
  for (const c of candidates) {
    if (!c) continue;
    const key = String(c).trim().toLowerCase();
    if (CITY_STATE[key]) return CITY_STATE[key];
    if (/^[A-Z]{2}$/.test(String(c))) return String(c);
  }
  return undefined;
}

export interface PayslipCalc {
  onRollDays: number;
  paidDays: number;
  lossOfPayDays: number;
  periodDays: number;
  basic: number;
  earnings: { name: string; amount: number; fullMonthAmount?: number }[];
  deductions: { name: string; amount: number }[];
  gross: number;
  totalDeductions: number;
  net: number;
  currency: string;
}

/**
 * Works out one payslip for a period.
 * - Pay is prorated on calendar days, using the salary record in effect on each day,
 *   so joiners, leavers and pay revisions in the middle of the month are handled.
 * - Weekends, holidays, paid leave, late, half-day and work-from-home days are paid.
 * - Loss of pay: ABSENT days not covered by approved paid leave, and approved unpaid leave on working days.
 * - Overtime is paid only when the tenant's payroll config turns it on.
 * - For India (config country IN) the employee's PF, ESI and professional tax are deducted
 *   unless config.statutory.enabled is false. Income tax (TDS) is not worked out here.
 */
export async function calculatePayslip(tenantId: any, employee: any, periodStart: Date, periodEnd: Date): Promise<PayslipCalc | null> {
  const config: any = await db.PayrollConfig.findOne({ tenantId }).lean();
  const startT = new Date(ymd(periodStart)).getTime();
  const endT = new Date(ymd(periodEnd)).getTime();
  const periodDays = Math.round((endT - startT) / DAY_MS) + 1;

  const firstDay = employee.hireDate ? ymd(employee.hireDate) : null;
  const leftOn = employee.lastWorkingDay || employee.terminationDate;
  const lastDay = leftOn ? ymd(leftOn) : null;

  const records: any[] = await db.SalaryRecord.find({
    tenantId,
    employeeId: employee._id,
    effectiveFrom: { $lte: new Date(ymd(periodEnd) + 'T23:59:59Z') },
    $or: [{ effectiveTo: null }, { effectiveTo: { $exists: false } }, { effectiveTo: { $gte: new Date(ymd(periodStart)) } }],
  }).sort({ effectiveFrom: 1 }).lean();
  if (!records.length) return null;
  const recordOn = (d: string) => {
    let pick: any = null;
    for (const r of records) {
      if (ymd(r.effectiveFrom) <= d && (!r.effectiveTo || ymd(r.effectiveTo) >= d)) pick = r;
    }
    return pick;
  };

  // Loss-of-pay days
  const [attendance, leaves]: [any[], any[]] = await Promise.all([
    db.AttendanceRecord.find({ tenantId, employeeId: employee._id, date: { $gte: new Date(startT), $lte: new Date(endT) } }).lean(),
    db.LeaveRequest.find({
      tenantId, employeeId: employee._id, status: 'APPROVED',
      startDate: { $lte: new Date(endT) }, endDate: { $gte: new Date(startT) },
    }).populate('leaveTypeId', 'isPaid').lean(),
  ]);
  const paidLeave = new Set<string>();
  const unpaidLeave = new Map<string, number>();
  for (const l of leaves) {
    const paid = (l.leaveTypeId as any)?.isPaid !== false;
    for (let t = new Date(ymd(l.startDate)).getTime(); t <= new Date(ymd(l.endDate)).getTime(); t += DAY_MS) {
      const d = ymd(new Date(t));
      if (paid) paidLeave.add(d);
      else unpaidLeave.set(d, l.isHalfDay ? 0.5 : 1);
    }
  }
  const lop = new Map<string, number>();
  for (const a of attendance) {
    const d = ymd(a.date);
    if (a.status === 'ABSENT' && !paidLeave.has(d)) lop.set(d, 1);
  }
  // Unpaid leave only costs pay on days the person would have worked.
  const worked = new Set(attendance.filter((a) => a.status !== 'ABSENT').map((a) => ymd(a.date)));
  const holidays = new Set(
    (await db.Holiday.find({ tenantId, date: { $gte: new Date(startT), $lte: new Date(endT) } }).select('date').lean()).map((h: any) => ymd(h.date)),
  );
  const perWeek = Number(config?.workingDaysPerWeek || 5);
  const weekend = perWeek >= 7 ? new Set<number>() : perWeek === 6 ? new Set([0]) : new Set([0, 6]);
  for (const [d, amount] of unpaidLeave) {
    const day = new Date(d).getUTCDay();
    if (worked.has(d) || weekend.has(day) || holidays.has(d)) continue;
    lop.set(d, Math.max(lop.get(d) || 0, amount));
  }

  // Prorate every component on calendar days.
  const totals = new Map<string, { amount: number; full: number }>();
  const add = (name: string, perDay: number, full: number, weight: number) => {
    const cur = totals.get(name) || { amount: 0, full: 0 };
    cur.amount += perDay * weight;
    cur.full = full;
    totals.set(name, cur);
  };
  let onRollDays = 0; let paidDays = 0; let lossOfPayDays = 0;
  for (let t = startT; t <= endT; t += DAY_MS) {
    const d = ymd(new Date(t));
    if (firstDay && d < firstDay) continue;
    if (lastDay && d > lastDay) continue;
    onRollDays++;
    const rec = recordOn(d);
    if (!rec) continue;
    const lost = lop.get(d) || 0;
    lossOfPayDays += lost;
    const weight = 1 - lost;
    if (weight <= 0) continue;
    paidDays += weight;
    add('Basic Salary', Number(rec.basicSalary) / periodDays, Number(rec.basicSalary), weight);
    for (const c of rec.components || []) {
      if (c.type === 'ALLOWANCE' || c.type === 'EARNING') add(c.name, Number(c.amount || 0) / periodDays, Number(c.amount || 0), weight);
    }
  }
  if (onRollDays === 0) return null;

  const earnings: { name: string; amount: number; fullMonthAmount?: number }[] = [...totals.entries()].map(([name, v]) => ({ name, amount: Math.round(v.amount), fullMonthAmount: v.full }));
  const basic = earnings.find((e) => e.name === 'Basic Salary')?.amount || 0;

  if (config?.overtimeEnabled) {
    const hours = attendance.reduce((s, a) => s + Number(a.overtime || 0), 0);
    const latest = records[records.length - 1];
    const hourly = Number(latest.basicSalary) / periodDays / Number(config.workingHoursPerDay || 8);
    const pay = Math.round(hourly * Number(config.overtimeMultiplier || 1.5) * hours);
    if (pay > 0) earnings.push({ name: 'Overtime', amount: pay });
  }

  const gross = earnings.reduce((s, e) => s + e.amount, 0);
  const deductions: { name: string; amount: number }[] = [];
  // Fixed deductions from the salary record (taken from the record in effect at the period end).
  const lastRec = recordOn(lastDay && lastDay < ymd(periodEnd) ? lastDay : ymd(periodEnd)) || records[records.length - 1];
  for (const c of lastRec.components || []) {
    if (c.type === 'DEDUCTION') deductions.push({ name: c.name, amount: Math.round(Number(c.amount || 0)) });
  }

  const statutory = config?.statutory || {};
  if (String(config?.country || '').toUpperCase() === 'IN' && statutory.enabled !== false && gross > 0) {
    const pfCeiling = Number(statutory.pfWageCeiling ?? 15000);
    const pf = Math.round(Math.min(basic, pfCeiling) * Number(statutory.pfRate ?? 0.12));
    if (pf > 0) deductions.push({ name: 'Provident Fund (employee)', amount: pf });
    const esiLimit = Number(statutory.esiWageLimit ?? 21000);
    if (gross <= esiLimit) {
      const esi = Math.ceil(gross * Number(statutory.esiRate ?? 0.0075));
      if (esi > 0) deductions.push({ name: 'ESI (employee)', amount: esi });
    }
    if (statutory.professionalTax !== false) {
      const pt = professionalTax(stateOf(employee), gross, new Date(endT).getUTCMonth() + 1);
      if (pt > 0) deductions.push({ name: 'Professional Tax', amount: pt });
    }
  }

  const totalDeductions = deductions.reduce((s, d) => s + d.amount, 0);
  return {
    onRollDays, paidDays, lossOfPayDays, periodDays, basic, earnings, deductions, gross, totalDeductions,
    net: gross - totalDeductions,
    currency: config?.currency || records[records.length - 1].currency || 'USD',
  };
}
