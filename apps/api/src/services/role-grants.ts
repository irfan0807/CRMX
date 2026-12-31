import { AuthRequest, isPlatformAdmin } from '../middleware/auth';
import { ForbiddenError } from '../middleware/errorHandler';

/**
 * Nobody hands out more than they hold where it matters most: the platform owner's company
 * permissions come only from the platform owner, and full access only from someone who has it.
 */
export function assertMayGrant(req: AuthRequest, permissions: unknown) {
  if (!Array.isArray(permissions) || isPlatformAdmin(req)) return;
  const wanted = permissions.map(String);
  if (wanted.some((p) => p.startsWith('tenants:'))) {
    throw new ForbiddenError('Tenant permissions can only be granted by the platform owner');
  }
  const full = (p: string) => p === '*' || p === 'admin:*';
  if (wanted.some(full) && !req.user!.role.permissions.some(full)) {
    throw new ForbiddenError('Only a full admin can give full access');
  }
}
