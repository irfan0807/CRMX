import { db } from '../config/database';
import { taxForYear, financialYear, ageOn, TaxRegime, hraExemption } from './income-tax';

/** One-off pay for this payslip only, such as a bonus or an arrear. */
export interface OneTimeEarning { name: string; amount: number }

const isHra = (name: string) => /^(hra|house rent)/i.test(String(name || '').trim());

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
  incomeTax: number;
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
 *   unless config.statutory.enabled is false, and income tax (TDS) unless config.statutory.tds is false.
 *   TDS spreads the year's tax (see income-tax.ts) over the months left in the financial year:
 *   salary paid so far (earlier payslips and any TaxOpening), this month, and the rest of the year
 *   projected at the current monthly salary, up to the last working day when one is set.
 */
export async function calculatePayslip(
  tenantId: any, employee: any, periodStart: Date, periodEnd: Date, oneTime: OneTimeEarning[] = [],
): Promise<PayslipCalc | null> {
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

  // Regular pay drives PF, ESI and professional tax; one-off pay adds to gross and income tax only.
  const regularGross = earnings.reduce((s, e) => s + e.amount, 0);
  const oneTimeTotal = oneTime.reduce((s, e) => s + Math.round(Number(e.amount || 0)), 0);
  for (const e of oneTime) if (Number(e.amount) > 0) earnings.push({ name: e.name, amount: Math.round(Number(e.amount)) });
  const gross = regularGross + oneTimeTotal;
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
    if (regularGross <= esiLimit) {
      const esi = Math.ceil(regularGross * Number(statutory.esiRate ?? 0.0075));
      if (esi > 0) deductions.push({ name: 'ESI (employee)', amount: esi });
    }
    if (statutory.professionalTax !== false) {
      const pt = professionalTax(stateOf(employee), regularGross, new Date(endT).getUTCMonth() + 1);
      if (pt > 0) deductions.push({ name: 'Professional Tax', amount: pt });
    }
    if (statutory.tds !== false) {
      const tds = await monthlyTds({
        tenantId, employee, statutory, periodStart: new Date(startT), periodEnd: new Date(endT),
        gross: regularGross, oneTime: oneTimeTotal, pf, pt: deductions.find((d) => d.name === 'Professional Tax')?.amount || 0,
        latest: lastRec, lastDay,
        thisBasic: basic, thisHra: earnings.filter((e) => isHra(e.name)).reduce((s, e) => s + e.amount, 0),
      });
      if (tds > 0) deductions.push({ name: INCOME_TAX, amount: tds });
    }
  }

  const totalDeductions = deductions.reduce((s, d) => s + d.amount, 0);
  return {
    onRollDays, paidDays, lossOfPayDays, periodDays, basic, earnings, deductions, gross, totalDeductions,
    incomeTax: deductions.find((d) => d.name === INCOME_TAX)?.amount || 0,
    net: gross - totalDeductions,
    currency: config?.currency || records[records.length - 1].currency || 'INR',
  };
}

export const INCOME_TAX = 'Income Tax (TDS)';

const monthStart = (y: number, m: number) => new Date(Date.UTC(y, m, 1));
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** This month's TDS: the year's tax not yet deducted, spread over this and the remaining months. */
async function monthlyTds(a: {
  tenantId: any; employee: any; statutory: any; periodStart: Date; periodEnd: Date;
  gross: number; oneTime: number; pf: number; pt: number; latest: any; lastDay: string | null;
  thisBasic: number; thisHra: number;
}): Promise<number> {
  const fy = financialYear(a.periodEnd);
  const regime: TaxRegime = a.employee.taxRegime === 'OLD' ? 'OLD' : 'NEW';

  const [earlier, opening]: [any[], any] = await Promise.all([
    db.Payslip.find({
      tenantId: a.tenantId, employeeId: a.employee._id, status: { $ne: 'CANCELLED' },
      payPeriodStart: { $gte: new Date(fy.start) }, payPeriodEnd: { $lt: a.periodStart },
    }).select('grossSalary earnings deductions incomeTax').lean(),
    db.TaxOpening.findOne({ tenantId: a.tenantId, employeeId: a.employee._id, financialYear: fy.label }).lean(),
  ]);
  const deductionOf = (p: any, name: string) => (p.deductions || []).filter((d: any) => d.name === name).reduce((s: number, d: any) => s + Number(d.amount || 0), 0);

  let grossSoFar = Number(opening?.grossSalary || 0);
  let taxSoFar = Number(opening?.incomeTaxDeducted || 0);
  let ptSoFar = Number(opening?.professionalTax || 0);
  let pfSoFar = Number(opening?.employeePf || 0);
  let basicSoFar = Number(opening?.basicSalary || 0);
  let hraSoFar = Number(opening?.hraReceived || 0);
  for (const p of earlier) {
    for (const e of p.earnings || []) {
      if (e.name === 'Basic Salary') basicSoFar += Number(e.amount || 0);
      else if (isHra(e.name)) hraSoFar += Number(e.amount || 0);
    }
    grossSoFar += Number(p.grossSalary || 0);
    taxSoFar += p.incomeTax != null ? Number(p.incomeTax) : deductionOf(p, INCOME_TAX);
    ptSoFar += deductionOf(p, 'Professional Tax');
    pfSoFar += deductionOf(p, 'Provident Fund (employee)');
  }

  // The rest of the year, at the current full monthly salary.
  const monthlyGross = Number(a.latest.basicSalary || 0) + (a.latest.components || [])
    .filter((c: any) => c.type === 'ALLOWANCE' || c.type === 'EARNING')
    .reduce((s: number, c: any) => s + Number(c.amount || 0), 0);
  const pfCeiling = Number(a.statutory.pfWageCeiling ?? 15000);
  const monthlyPf = Math.round(Math.min(Number(a.latest.basicSalary || 0), pfCeiling) * Number(a.statutory.pfRate ?? 0.12));
  const state = stateOf(a.employee);
  const monthlyHra = (a.latest.components || []).filter((c: any) => isHra(c.name) && (c.type === 'ALLOWANCE' || c.type === 'EARNING'))
    .reduce((s: number, c: any) => s + Number(c.amount || 0), 0);
  let futureGross = 0; let futurePt = 0; let futurePf = 0; let futureMonths = 0; let futureBasic = 0; let futureHra = 0;
  const fyEnd = fy.end;
  const end = a.periodEnd;
  for (let y = end.getUTCFullYear(), m = end.getUTCMonth() + 1; ; m++) {
    if (m > 11) { m = 0; y++; }
    const first = monthStart(y, m).toISOString().slice(0, 10);
    if (first > fyEnd) break;
    if (a.lastDay && first > a.lastDay) break;
    let share = 1;
    if (a.lastDay && a.lastDay < `${first.slice(0, 8)}${String(daysIn(y, m)).padStart(2, '0')}`) {
      share = Number(a.lastDay.slice(8, 10)) / daysIn(y, m);
    }
    const g = monthlyGross * share;
    futureGross += g;
    futureBasic += Number(a.latest.basicSalary || 0) * share;
    futureHra += monthlyHra * share;
    futurePf += Math.round(monthlyPf * share);
    if (a.statutory.professionalTax !== false) futurePt += professionalTax(state, g, m + 1);
    futureMonths++;
  }

  const declarations = a.employee.taxDeclarations || {};
  const hra = regime === 'OLD' ? hraExemption({
    hraReceived: hraSoFar + a.thisHra + futureHra,
    basicSalary: basicSoFar + a.thisBasic + futureBasic,
    rentPaid: Number(declarations.rentPaidAnnual || 0),
    city: declarations.rentCity || a.employee.locationId || a.employee.currentAddress?.city,
  }) : 0;
  const yearTax = (extra: number) => taxForYear({
    regime,
    age: ageOn(a.employee.dateOfBirth, new Date(fy.end)),
    grossSalary: grossSoFar + a.gross + futureGross + extra,
    professionalTax: ptSoFar + a.pt + futurePt,
    employeePf: pfSoFar + a.pf + futurePf,
    declared80C: Number(declarations.section80C || 0),
    otherDeductions: Number(declarations.otherDeductions || 0),
    hraExemption: hra,
    hasPan: Boolean(a.employee.taxId),
  }).annualTax;
  // Regular pay: the year's tax still due, spread over the months left.
  const regular = Math.max(0, yearTax(0) - taxSoFar) / (futureMonths + 1);
  // One-off pay: all the extra tax it causes is taken this month.
  const oneOff = a.oneTime > 0 ? Math.max(0, yearTax(a.oneTime) - yearTax(0)) : 0;
  return Math.round(regular + oneOff);
}
