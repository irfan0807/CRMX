// Date helpers. All business dates are India dates (IST, UTC+05:30) written as YYYY-MM-DD.
export const IST_OFFSET_MIN = 330;

export function ymd(d) { return d.toISOString().slice(0, 10); }
export function addDays(dateStr, n) { const d = new Date(dateStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return ymd(d); }
export function dow(dateStr) { return new Date(dateStr + 'T00:00:00Z').getUTCDay(); } // 0 = Sunday
export function isWeekend(dateStr) { const w = dow(dateStr); return w === 0 || w === 6; }
export function daysInMonth(year, month) { return new Date(Date.UTC(year, month, 0)).getUTCDate(); } // month 1-12
export function monthStart(year, month) { return `${year}-${String(month).padStart(2, '0')}-01`; }
export function monthEnd(year, month) { return `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth(year, month)).padStart(2, '0')}`; }
export function eachDay(from, to) { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; }
/** An India wall-clock time on a date, as a UTC ISO string. */
export function istToUtcIso(dateStr, hh, mm) {
  const ms = Date.parse(dateStr + 'T00:00:00Z') + (hh * 60 + mm - IST_OFFSET_MIN) * 60000;
  return new Date(ms).toISOString();
}
/** A weekly off day: Saturday and Sunday for a 5-day week, Sunday only for a 6-day week. */
export function isOffDay(dateStr, workingDaysPerWeek = 5) {
  const w = dow(dateStr);
  if (workingDaysPerWeek >= 7) return false;
  if (workingDaysPerWeek === 6) return w === 0;
  return w === 0 || w === 6;
}
