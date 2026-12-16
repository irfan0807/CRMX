import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { db } from '../config/database';
import { UnauthorizedError, ForbiddenError } from './errorHandler';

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
  };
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
    
    const decoded = jwt.verify(token, config.jwt.secret) as any;

    const user = await db.User.findById(decoded.sub).populate('roleId');

    if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
      throw new UnauthorizedError('User not found or inactive');
    }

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
      employeeId: user.employeeId?.toString() || undefined,
    };

    next();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      next(error);
    } else if (error instanceof jwt.JsonWebTokenError) {
      next(new UnauthorizedError('Invalid token'));
    } else if (error instanceof jwt.TokenExpiredError) {
      next(new UnauthorizedError('Token expired'));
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
  if (userPermissions.includes(`${resource}:manage`)) return true;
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

    // Admin bypass
    if (userPermissions.includes('*') || userPermissions.includes('admin:*')) {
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
    const decoded = jwt.verify(token, config.jwt.secret) as any;

    const user = await db.User.findById(decoded.sub).populate('roleId');

    if (user && user.status === 'ACTIVE' && !user.deletedAt) {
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
