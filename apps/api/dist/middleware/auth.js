"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.optionalAuth = exports.requireRoles = exports.requirePermissions = exports.authenticate = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const config_1 = require("../config");
const database_1 = require("../config/database");
const errorHandler_1 = require("./errorHandler");
const authenticate = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            throw new errorHandler_1.UnauthorizedError('No token provided');
        }
        const token = authHeader.split(' ')[1];
        const decoded = jsonwebtoken_1.default.verify(token, config_1.config.jwt.secret);
        const user = await database_1.prisma.user.findUnique({
            where: { id: decoded.sub },
            include: {
                role: true,
                tenant: true,
            },
        });
        if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
            throw new errorHandler_1.UnauthorizedError('User not found or inactive');
        }
        req.user = {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            tenantId: user.tenantId,
            role: {
                id: user.role.id,
                name: user.role.name,
                permissions: user.role.permissions,
            },
            employeeId: user.employeeId || undefined,
        };
        next();
    }
    catch (error) {
        if (error instanceof errorHandler_1.UnauthorizedError) {
            next(error);
        }
        else if (error instanceof jsonwebtoken_1.default.JsonWebTokenError) {
            next(new errorHandler_1.UnauthorizedError('Invalid token'));
        }
        else if (error instanceof jsonwebtoken_1.default.TokenExpiredError) {
            next(new errorHandler_1.UnauthorizedError('Token expired'));
        }
        else {
            next(error);
        }
    }
};
exports.authenticate = authenticate;
const requirePermissions = (...permissions) => {
    return (req, res, next) => {
        if (!req.user) {
            return next(new errorHandler_1.UnauthorizedError('Not authenticated'));
        }
        const userPermissions = req.user.role.permissions;
        // Admin bypass
        if (userPermissions.includes('*') || userPermissions.includes('admin:*')) {
            return next();
        }
        const hasPermission = permissions.some((permission) => userPermissions.includes(permission));
        if (!hasPermission) {
            return next(new errorHandler_1.ForbiddenError(`Missing required permissions: ${permissions.join(', ')}`));
        }
        next();
    };
};
exports.requirePermissions = requirePermissions;
const requireRoles = (...roles) => {
    return (req, res, next) => {
        if (!req.user) {
            return next(new errorHandler_1.UnauthorizedError('Not authenticated'));
        }
        const hasRole = roles.some((role) => req.user.role.name.toLowerCase() === role.toLowerCase());
        if (!hasRole) {
            return next(new errorHandler_1.ForbiddenError(`Required roles: ${roles.join(', ')}`));
        }
        next();
    };
};
exports.requireRoles = requireRoles;
const optionalAuth = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return next();
        }
        const token = authHeader.split(' ')[1];
        const decoded = jsonwebtoken_1.default.verify(token, config_1.config.jwt.secret);
        const user = await database_1.prisma.user.findUnique({
            where: { id: decoded.sub },
            include: { role: true },
        });
        if (user && user.status === 'ACTIVE' && !user.deletedAt) {
            req.user = {
                id: user.id,
                email: user.email,
                firstName: user.firstName,
                lastName: user.lastName,
                tenantId: user.tenantId,
                role: {
                    id: user.role.id,
                    name: user.role.name,
                    permissions: user.role.permissions,
                },
                employeeId: user.employeeId || undefined,
            };
        }
        next();
    }
    catch (error) {
        // Ignore token errors for optional auth
        next();
    }
};
exports.optionalAuth = optionalAuth;
//# sourceMappingURL=auth.js.map