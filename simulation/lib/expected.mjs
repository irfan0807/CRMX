// What the numbers SHOULD be, worked out from the synthetic data alone (no CRMX code).
import { eachDay, isWeekend, daysInMonth, monthStart, monthEnd } from './dates.mjs';
import { monthlySplit } from './salary.mjs';

export function onRoll(e, d) { return d >= e.hireDate && (!e.lastWorkingDay || d <= e.lastWorkingDay); }

/** Salary in effect on a date, after any revision. */
export function salaryOn(e, d, revisions) {
  const rs = revisions.filter((r) => r.key === e.key && r.date <= d).sort((a, b) => a.date.localeCompare(b.date));
  return rs.length ? monthlySplit(rs[rs.length - 1].newAnnualCtc) : e.salary;
}

/** Professional tax per month, by the state of the office (simplified 2026 slabs). */
export function professionalTax(city, gross) {
  switch (city) {
    case 'Bengaluru': return gross >= 25000 ? 200 : 0; // Karnataka
    case 'Pune':
    case 'Mumbai': return gross > 10000 ? 200 : gross > 7500 ? 175 : 0; // Maharashtra (300 in February)
    case 'Hyderabad': return gross > 20000 ? 200 : gross > 15000 ? 150 : 0; // Telangana
    case 'Chennai': return gross > 75000 ? 208 : gross > 45000 ? 171 : 0; // Tamil Nadu, half-yearly spread monthly
    case 'Kolkata': return gross > 40000 ? 200 : gross > 25000 ? 150 : gross > 15000 ? 130 : gross > 10000 ? 110 : 0; // West Bengal
    default: return 0; // Gurugram: Haryana has no PT
  }
}

/**
 * Indian-style monthly payroll: salary is prorated on calendar days, weekends,
 * holidays and approved paid leave are paid, unplanned absences are loss of pay.
 * Statutory: employee PF 12% of basic up to the 15,000 ceiling, ESI 0.75% when gross
 * is at most 21,000, professional tax by state. Income tax (TDS) depends on each
 * person's declarations, so it is left out of "net before TDS".
 */
export function expectedPayslip(e, year, month, data, lopDates) {
  const dim = daysInMonth(year, month);
  const revisions = data.events.filter((x) => x.type === 'REVISION');
  let gross = 0; let basic = 0; let paidDays = 0;
  for (const d of eachDay(monthStart(year, month), monthEnd(year, month))) {
    if (!onRoll(e, d)) continue;
    if (lopDates.has(`${e.key}|${d}`)) continue;
    const s = salaryOn(e, d, revisions);
    gross += s.gross / dim; basic += s.basic / dim; paidDays++;
  }
  gross = Math.round(gross); basic = Math.round(basic);
  const pf = Math.round(Math.min(basic, 15000) * 0.12);
  const esi = gross <= 21000 ? Math.ceil(gross * 0.0075) : 0;
  const pt = gross > 0 ? professionalTax(e.city, gross) : 0;
  return { paidDays, daysInMonth: dim, gross, basic, pf, esi, pt, netBeforeTds: gross - pf - esi - pt };
}

/** Working days between two dates (skipping weekends and company holidays). */
export function workingDaysBetween(start, end, holidays) {
  return eachDay(start, end).filter((d) => !isWeekend(d) && !holidays.some((h) => h.date === d && h.type === 'PUBLIC')).length;
}
