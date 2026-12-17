import { db } from '../config/database';

/** Used when a company has not set its time zone. CRMX's customers are mostly in India. */
export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';

const cache = new Map<string, { zone: string; at: number }>();

function isZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone) return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The company's time zone from its settings, cached for a minute. */
export async function tenantTimeZone(tenantId: string): Promise<string> {
  const hit = cache.get(String(tenantId));
  if (hit && Date.now() - hit.at < 60000) return hit.zone;
  const tenant: any = await db.Tenant.findById(tenantId).select('settings').lean();
  const zone = isZone(tenant?.settings?.timezone) ? tenant.settings.timezone : DEFAULT_TIME_ZONE;
  cache.set(String(tenantId), { zone, at: Date.now() });
  return zone;
}

/** The calendar date (YYYY-MM-DD) in a time zone at a moment. */
export function dateIn(zone: string, at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Today's date where the company is. */
export async function tenantToday(tenantId: string, at: Date = new Date()): Promise<string> {
  return dateIn(await tenantTimeZone(tenantId), at);
}
