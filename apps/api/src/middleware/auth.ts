import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { db } from '../config/database';
import { UnauthorizedError, ForbiddenError } from './errorHandler';
import { tenantAccess } from '../services/tenant-access';
import { sessionIsOpen } from '../services/sessions';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    tenantId: string;
    role: {
      id: string;
      name: string;
      permissions: string[];
    };
    employeeId?: string;
    sessionId?: string;
  };
}

/** The claims of a sign-in token. Refresh tokens only work at /auth/refresh. */
function readAccessToken(token: string): any {
  const claims = jwt.verify(token, config.jwt.secret) as any;
  if (claims.typ !== 'access' || !claims.sid) throw new UnauthorizedError('Please sign in again');
  return claims;
}

export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('No token provided');
    }

    const token = authHeader.split(' ')[1];
    
    const decoded = readAccessToken(token);

    const [user, open] = await Promise.all([
      db.User.findById(decoded.sub).populate('roleId'),
      sessionIsOpen(decoded.sid, decoded.sub),
    ]);

    // Signing out, a password change or losing access ends the session, and its tokens with it.
    if (!open) throw new UnauthorizedError('Session ended. Please sign in again');

    if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
      throw new UnauthorizedError('User not found or inactive');
    }

    // A password change or reset signs out tokens issued before it.
    const changedAt = (user as any).passwordChangedAt as Date | undefined;
    if (changedAt && typeof decoded.iat === 'number' && decoded.iat < Math.floor(changedAt.getTime() / 1000)) {
      throw new UnauthorizedError('Session ended after a password change');
    }

    const role = user.roleId as any;
    const rawTenant: any = user.tenantId;
    const tenantId = rawTenant?._id ? String(rawTenant._id) : rawTenant?.toString();

    // A company the platform owner has switched off loses access at once, open sessions included.
    const access = await tenantAccess(tenantId || '');
    if (!access.allowed) throw new ForbiddenError(access.reason || 'Company access is switched off');

    req.user = {
      id: user._id.toString(),
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      tenantId: tenantId || '',
      role: {
        id: role._id.toString(),
        name: role.name,
        permissions: role.permissions as string[],
      },
      employeeId: user.employeeId?.toString() || undefined,
      sessionId: String(decoded.sid),
    };

    next();
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      next(error);
    } else if (error instanceof jwt.TokenExpiredError) {
      next(new UnauthorizedError('Token expired'));
    } else if (error instanceof jwt.JsonWebTokenError) {
      next(new UnauthorizedError('Invalid token'));
    } else {
      next(error);
    }
  }
};

/**
 * Roles are stored with coarse permissions ("employees:write", "tenants:manage"), while
 * routes ask for specific ones ("employees:create", "employees:update"). A "write"
 * permission covers create and update; a "manage" permission covers everything on
 * that resource.
 */
export const grantsPermission = (userPermissions: string[], permission: string): boolean => {
  if (userPermissions.includes(permission)) return true;
  const [resource, action] = permission.split(':');
  // Tenant management belongs to the platform owner only and is never implied by a wildcard.
  if (resource === 'tenants') return false;
  if (userPermissions.includes(`${resource}:manage`) || userPermissions.includes(`${resource}:*`)) return true;
  if ((action === 'create' || action === 'update') && userPermissions.includes(`${resource}:write`)) {
    return true;
  }
  return false;
};

export const requirePermissions = (...permissions: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new UnauthorizedError('Not authenticated'));
    }

    const userPermissions = req.user.role.permissions;

    // Admin bypass (a company admin's "*" never reaches tenant management, see grantsPermission)
    if (
      (userPermissions.includes('*') || userPermissions.includes('admin:*')) &&
      !permissions.every((p) => p.startsWith('tenants:'))
    ) {
      return next();
    }

    const hasPermission = permissions.some((permission) =>
      grantsPermission(userPermissions, permission),
    );

    if (!hasPermission) {
      return next(
        new ForbiddenError(`Missing required permissions: ${permissions.join(', ')}`),
      );
    }

    next();
  };
};

/**
 * The platform owner (the SaaS operator) manages tenants. Each customer's own admin has "*"
 * inside their company but must never see or change other companies, so this checks for the
 * explicit "tenants:manage" permission and ignores wildcards.
 */
export const PLATFORM_PERMISSION = 'tenants:manage';

export const isPlatformAdmin = (req: AuthRequest): boolean =>
  !!req.user?.role.permissions.includes(PLATFORM_PERMISSION);

export const requirePlatformAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) return next(new UnauthorizedError('Not authenticated'));
  if (!isPlatformAdmin(req)) return next(new ForbiddenError('Only the platform owner can manage tenants'));
  next();
};

/** True when the user may act on everything of this kind in their company (admin "*" or resource:manage). */
export const hasFullAccess = (req: AuthRequest, resource: string): boolean => {
  const p = req.user?.role.permissions || [];
  return p.includes('*') || p.includes('admin:*') || p.includes(`${resource}:manage`) || p.includes(`${resource}:*`);
};

/** True when the user holds this permission, counting the admin wildcard and coarse permissions. */
export const hasPermission = (req: AuthRequest, permission: string): boolean => {
  const p = req.user?.role.permissions || [];
  if ((p.includes('*') || p.includes('admin:*')) && !permission.startsWith('tenants:')) return true;
  return grantsPermission(p, permission);
};

export const requireRoles = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new UnauthorizedError('Not authenticated'));
    }

    const hasRole = roles.some(
      (role) => req.user!.role.name.toLowerCase() === role.toLowerCase(),
    );

    if (!hasRole) {
      return next(new ForbiddenError(`Required roles: ${roles.join(', ')}`));
    }

    next();
  };
};

export const optionalAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    const token = authHeader.split(' ')[1];
    const decoded = readAccessToken(token);
    if (!(await sessionIsOpen(decoded.sid, decoded.sub))) return next();

    const user = await db.User.findById(decoded.sub).populate('roleId');

    const owner: any = user?.tenantId;
    const ownerId = owner?._id ? String(owner._id) : owner?.toString();
    if (user && user.status === 'ACTIVE' && !user.deletedAt && ownerId && (await tenantAccess(ownerId)).allowed) {
      const role = user.roleId as any;
      const rawTenant: any = user.tenantId;
      const tenantId = rawTenant?._id ? String(rawTenant._id) : rawTenant?.toString();
      req.user = {
        id: user._id.toString(),
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        tenantId: tenantId || '',
        role: {
          id: role._id.toString(),
          name: role.name,
          permissions: role.permissions as string[],
        },
        employeeId: user.employeeId?.toString(),
      };
    }

    next();
  } catch (error) {
    // Ignore token errors for optional auth
    next();
  }
};
