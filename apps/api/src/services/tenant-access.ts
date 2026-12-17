import { db } from '../config/database';
import { ForbiddenError, BadRequestError } from '../middleware/errorHandler';

/**
 * Whether a company may use CRMX right now. The platform owner switches a company off by
 * setting isActive false, or its subscription to SUSPENDED or CANCELLED. PAST_DUE still works,
 * so a late payment doesn't lock 600 people out mid-shift.
 */
export interface TenantAccess {
  allowed: boolean;
  reason?: string;
}

const BLOCKED_STATUSES = new Set(['SUSPENDED', 'CANCELLED']);
const TTL_MS = 15_000;
const cache = new Map<string, { access: TenantAccess; at: number }>();

export async function tenantAccess(tenantId: string): Promise<TenantAccess> {
  const key = String(tenantId);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.access;

  const tenant: any = await db.Tenant.findById(key).select('isActive subscriptionStatus deletedAt').lean();
  let access: TenantAccess = { allowed: true };
  if (!tenant || tenant.deletedAt) access = { allowed: false, reason: 'This company no longer exists on CRMX.' };
  else if (tenant.isActive === false) access = { allowed: false, reason: "This company's CRMX access is switched off. Contact your CRMX account manager." };
  else if (BLOCKED_STATUSES.has(tenant.subscriptionStatus)) access = { allowed: false, reason: "This company's CRMX subscription is not active. Contact your CRMX account manager." };

  cache.set(key, { access, at: Date.now() });
  return access;
}

/** Throws 403 when the company may not use CRMX. */
export async function assertTenantAccess(tenantId: string): Promise<void> {
  const access = await tenantAccess(tenantId);
  if (!access.allowed) throw new ForbiddenError(access.reason || 'Company access is switched off');
}

/** Call after the platform owner changes a company, so the change takes effect at once on this server. */
export function forgetTenantAccess(tenantId?: string): void {
  if (tenantId) cache.delete(String(tenantId));
  else cache.clear();
}

/** People who count against a company's plan: everyone still employed. */
export const EMPLOYED_STATUSES = ['ACTIVE', 'ON_LEAVE', 'PROBATION', 'NOTICE_PERIOD'];

export async function seatsInUse(tenantId: string): Promise<number> {
  return db.Employee.countDocuments({ tenantId, deletedAt: null, status: { $in: EMPLOYED_STATUSES } });
}

export async function seatLimit(tenantId: string): Promise<number> {
  const tenant: any = await db.Tenant.findById(tenantId).select('maxEmployees').lean();
  return tenant?.maxEmployees ?? 50;
}

/** How many more people the company's plan allows. */
export async function seatsLeft(tenantId: string): Promise<number> {
  const [used, limit] = await Promise.all([seatsInUse(tenantId), seatLimit(tenantId)]);
  return Math.max(0, limit - used);
}

/** Throws 400 when adding `adding` people would go past the company's plan. */
export async function assertSeats(tenantId: string, adding = 1): Promise<void> {
  const [used, limit] = await Promise.all([seatsInUse(tenantId), seatLimit(tenantId)]);
  if (used + adding > limit) {
    throw new BadRequestError(
      `Your plan allows ${limit} employees and you have ${used}. Ask your CRMX account manager to raise the limit.`,
    );
  }
}
