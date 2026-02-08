"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const database_1 = require("../config/database");
const config_1 = require("../config");
const errorHandler_1 = require("../middleware/errorHandler");
class AuthService {
    static async hashPassword(password) {
        return bcryptjs_1.default.hash(password, 12);
    }
    static async comparePassword(password, hash) {
        return bcryptjs_1.default.compare(password, hash);
    }
    static generateAccessToken(payload) {
        return jsonwebtoken_1.default.sign(payload, config_1.config.jwtSecret, {
            expiresIn: config_1.config.jwtExpiry,
        });
    }
    static generateRefreshToken(payload) {
        return jsonwebtoken_1.default.sign(payload, config_1.config.jwtRefreshSecret, {
            expiresIn: '7d',
        });
    }
    static verifyAccessToken(token) {
        try {
            return jsonwebtoken_1.default.verify(token, config_1.config.jwtSecret);
        }
        catch (error) {
            throw new errorHandler_1.UnauthorizedError('Invalid access token');
        }
    }
    static verifyRefreshToken(token) {
        try {
            return jsonwebtoken_1.default.verify(token, config_1.config.jwtRefreshSecret);
        }
        catch (error) {
            throw new errorHandler_1.UnauthorizedError('Invalid refresh token');
        }
    }
    static async createSession(userId, userAgent, ipAddress) {
        const user = await database_1.prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, tenantId: true, email: true },
        });
        if (!user) {
            throw new errorHandler_1.UnauthorizedError('User not found');
        }
        const payload = {
            userId: user.id,
            tenantId: user.tenantId,
            email: user.email,
        };
        const accessToken = this.generateAccessToken(payload);
        const refreshToken = this.generateRefreshToken(payload);
        // Store session
        await database_1.prisma.session.create({
            data: {
                userId: user.id,
                refreshToken,
                userAgent,
                ipAddress,
                expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
            },
        });
        return { accessToken, refreshToken };
    }
    static async refreshSession(refreshToken) {
        const payload = this.verifyRefreshToken(refreshToken);
        // Find and validate session
        const session = await database_1.prisma.session.findFirst({
            where: {
                refreshToken,
                isValid: true,
                expiresAt: { gt: new Date() },
            },
        });
        if (!session) {
            throw new errorHandler_1.UnauthorizedError('Invalid or expired session');
        }
        // Invalidate old session
        await database_1.prisma.session.update({
            where: { id: session.id },
            data: { isValid: false },
        });
        // Create new session
        return this.createSession(payload.userId, session.userAgent || undefined, session.ipAddress || undefined);
    }
    static async revokeSession(refreshToken) {
        await database_1.prisma.session.updateMany({
            where: { refreshToken },
            data: { isValid: false },
        });
    }
    static async revokeAllSessions(userId) {
        await database_1.prisma.session.updateMany({
            where: { userId },
            data: { isValid: false },
        });
    }
    static async validateLogin(email, password, tenantId) {
        const user = await database_1.prisma.user.findFirst({
            where: {
                email,
                ...(tenantId && { tenantId }),
            },
            include: {
                role: true,
                tenant: {
                    select: { id: true, name: true, domain: true, isActive: true },
                },
                employee: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        avatar: true,
                        department: { select: { name: true } },
                    },
                },
            },
        });
        if (!user) {
            throw new errorHandler_1.UnauthorizedError('Invalid email or password');
        }
        if (user.status !== 'ACTIVE') {
            throw new errorHandler_1.UnauthorizedError('Account is not active');
        }
        if (!user.tenant.isActive) {
            throw new errorHandler_1.UnauthorizedError('Tenant is not active');
        }
        const isValid = await this.comparePassword(password, user.passwordHash);
        if (!isValid) {
            // Log failed attempt
            await database_1.prisma.auditLog.create({
                data: {
                    tenantId: user.tenantId,
                    userId: user.id,
                    action: 'LOGIN_FAILED',
                    entityType: 'auth',
                    description: 'Failed login attempt',
                },
            });
            throw new errorHandler_1.UnauthorizedError('Invalid email or password');
        }
        // Update last login
        await database_1.prisma.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() },
        });
        const { accessToken, refreshToken } = await this.createSession(user.id);
        // Log successful login
        await database_1.prisma.auditLog.create({
            data: {
                tenantId: user.tenantId,
                userId: user.id,
                action: 'LOGIN',
                entityType: 'auth',
                description: 'Successful login',
            },
        });
        const { passwordHash, ...userWithoutPassword } = user;
        return { user: userWithoutPassword, accessToken, refreshToken };
    }
    static async changePassword(userId, currentPassword, newPassword) {
        const user = await database_1.prisma.user.findUnique({
            where: { id: userId },
        });
        if (!user) {
            throw new errorHandler_1.BadRequestError('User not found');
        }
        const isValid = await this.comparePassword(currentPassword, user.passwordHash);
        if (!isValid) {
            throw new errorHandler_1.BadRequestError('Current password is incorrect');
        }
        const hashedPassword = await this.hashPassword(newPassword);
        await database_1.prisma.user.update({
            where: { id: userId },
            data: {
                passwordHash: hashedPassword,
                passwordChangedAt: new Date(),
            },
        });
        // Revoke all existing sessions
        await this.revokeAllSessions(userId);
        // Log password change
        await database_1.prisma.auditLog.create({
            data: {
                tenantId: user.tenantId,
                userId: user.id,
                action: 'PASSWORD_CHANGE',
                entityType: 'auth',
                description: 'Password changed',
            },
        });
    }
    static generateRandomToken(length = 32) {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let token = '';
        for (let i = 0; i < length; i++) {
            token += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return token;
    }
}
exports.AuthService = AuthService;
exports.default = AuthService;
//# sourceMappingURL=auth.service.js.map