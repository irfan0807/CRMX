// Income tax (TDS) on salary, worked out from the synthetic data alone (no CRMX code).
// New regime for FY 2026-27, the default and what every Supermology employee is on:
// standard deduction 75,000; slabs 0-4L nil, 5%, 10%, 15%, 20%, 25% per 4L, above 24L 30%;
// no tax up to 12L of taxable income (rebate), with marginal relief just above it;
// surcharge 10% above 50L, 15% above 1Cr, 25% above 2Cr, with marginal relief; 4% cess.
import { eachDay, daysInMonth, monthStart, monthEnd } from './dates.mjs';
import { onRoll, salaryOn } from './expected.mjs';

const L = 100000;
const slabs = [[4 * L, 0], [8 * L, 0.05], [12 * L, 0.1], [16 * L, 0.15], [20 * L, 0.2], [24 * L, 0.25], [Infinity, 0.3]];
function slab(i) { let t = 0; let lo = 0; for (const [hi, r] of slabs) { if (i <= lo) break; t += (Math.min(i, hi) - lo) * r; lo = hi; } return t; }
function base(i) { return i <= 12 * L ? 0 : Math.min(slab(i), i - 12 * L); }
function sur(i) { return i > 500 * L ? 0.25 : i > 200 * L ? 0.25 : i > 100 * L ? 0.15 : i > 50 * L ? 0.1 : 0; }
export function newRegimeTax(grossYear) {
  const i = Math.max(0, Math.round((grossYear - 75000) / 10) * 10);
  let t = base(i) * (1 + sur(i));
  for (const th of [50 * L, 100 * L, 200 * L, 500 * L]) if (i > th) t = Math.min(t, base(th) * (1 + sur(th)) + (i - th));
  return Math.round(t * 1.04);
}

const ym = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
/** Gross for a month at the salary in force on each day, prorated for joining and leaving. */
function monthGross(e, y, m, revisions) {
  const dim = daysInMonth(y, m); let g = 0;
  for (const d of eachDay(monthStart(y, m), monthEnd(y, m))) if (onRoll(e, d)) g += salaryOn(e, d, revisions).gross / dim;
  return g;
}

/** What the company tells CRMX about April to September, before it went live (the "tax opening"). */
export function taxOpening(e, data) {
  if (e.hireDate >= '2026-10-01') return null;
  const rev = data.events.filter((x) => x.type === 'REVISION');
  let gross = 0;
  for (let m = 4; m <= 9; m++) gross += monthGross(e, 2026, m, rev);
  gross = Math.round(gross);
  // TDS the old payroll deducted: the year's tax spread evenly over the months worked so far.
  const yearAtSep = gross + 6 * e.salary.gross;
  const tds = Math.round(newRegimeTax(yearAtSep) * gross / yearAtSep);
  return { financialYear: '2026-27', grossSalary: gross, incomeTaxDeducted: tds };
}

/**
 * Expected TDS for each month we run payroll, chained: what was deducted before counts.
 * months carry runOn, the day payroll is run. grossByMonth: { '2026-10': gross, '2026-11': gross } as the expected payslips work it out.
 */
export function expectedTds(e, data, months, grossByMonth) {
  const rev = data.events.filter((x) => x.type === 'REVISION');
  const op = taxOpening(e, data);
  let grossSoFar = op?.grossSalary || 0; let taxSoFar = op?.incomeTaxDeducted || 0;
  const out = {};
  for (const { year, month, runOn } of months) {
    const g = grossByMonth[ym(year, month)] || 0;
    // payroll only knows someone is leaving once HR has recorded the exit
    const exit = data.events.find((x) => x.type === 'EXIT' && x.key === e.key);
    const leaves = e.lastWorkingDay && (!runOn || (exit ? exit.date : e.lastWorkingDay) <= runOn) ? e.lastWorkingDay : null;
    // the rest of the year, at the salary in force at the end of this month
    const last = monthEnd(year, month);
    const cur = salaryOn(e, last, rev).gross;
    let future = 0; let futureMonths = 0;
    for (let y = year, m = month + 1; ; m++) {
      if (m > 12) { m = 1; y++; }
      if (ym(y, m) > '2027-03') break;
      const first = monthStart(y, m);
      if (leaves && first > leaves) break;
      const dim = daysInMonth(y, m);
      const share = leaves && leaves < monthEnd(y, m) ? Number(leaves.slice(8, 10)) / dim : 1;
      future += cur * share; futureMonths++;
    }
    const year_ = newRegimeTax(grossSoFar + g + future);
    const tds = g > 0 ? Math.max(0, Math.round((year_ - taxSoFar) / (futureMonths + 1))) : 0;
    out[ym(year, month)] = tds;
    grossSoFar += g; taxSoFar += tds;
  }
  return out;
}
