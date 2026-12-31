import { useAuthStore } from '@/store/auth.store';

/** Today's date (YYYY-MM-DD) where the company is, which may differ from this device or from UTC. */
export function companyToday(): string {
  const user = useAuthStore.getState().user as { tenant?: { settings?: { timezone?: string } } } | null;
  const zone = user?.tenant?.settings?.timezone || 'Asia/Kolkata';
  const format = (timeZone?: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  try {
    return format(zone);
  } catch {
    return format();
  }
}

/** Dates without a time (leave days, pay periods, due dates) are stored as midnight UTC. */
export function formatDay(date: string | Date, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(new Date(date));
}
