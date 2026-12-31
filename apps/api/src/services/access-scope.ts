import { isValidObjectId, Model } from 'mongoose';
import { AuthRequest, hasFullAccess, hasPermission } from '../middleware/auth';
import { BadRequestError } from '../middleware/errorHandler';
import { reportIds } from './leave-days';

/**
 * Whether the caller may see this kind of record for the whole company. A plain "read" permission
 * means "mine and my team's"; HR and admins hold write or manage, and a read-only role that should
 * see everyone (an auditor, for example) is given "<resource>:read-all".
 */
export function seesWholeCompany(req: AuthRequest, resource: string, ...also: string[]): boolean {
  return hasFullAccess(req, resource) || [`${resource}:read-all`, ...also].some((p) => hasPermission(req, p));
}

/** The caller and everyone who reports to them, directly or through other managers. */
export async function ownAndTeamIds(req: AuthRequest): Promise<string[]> {
  const me = req.user!.employeeId;
  if (!me) return [];
  return [String(me), ...(await reportIds(req.user!.tenantId, me))];
}

/** Refuses an id that doesn't belong to the caller's company. Empty values are left to the caller. */
export async function assertInCompany(model: Model<any>, tenantId: string, id: unknown, label: string, extra: Record<string, unknown> = {}) {
  if (id === undefined || id === null || id === '') return;
  if (!isValidObjectId(id) || !(await model.exists({ _id: id, tenantId, ...extra }))) {
    throw new BadRequestError(`${label} not found`);
  }
}

/**
 * Refuses a parent (a manager, a parent department) that sits somewhere below the record itself,
 * which would make a loop and drop both from the tree.
 */
export async function assertNoLoop(model: Model<any>, tenantId: string, id: unknown, parentId: unknown, field: string, message: string) {
  const seen = new Set<string>();
  let next = parentId ? String(parentId) : '';
  while (next && !seen.has(next)) {
    if (next === String(id)) throw new BadRequestError(message);
    seen.add(next);
    const row: any = await model.findOne({ _id: next, tenantId }).select(field).lean();
    next = row?.[field] ? String(row[field]) : '';
  }
}
