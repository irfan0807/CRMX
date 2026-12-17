import { hashPassword, verifyPassword } from './password';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { User, Session, AuditLog } from '@super-crm/database';
import { config } from '../config';
import { UnauthorizedError, BadRequestError } from '../middleware/errorHandler';

interface TokenPayload {
  userId: string;
  tenantId: string;
  email: string;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export class AuthService {
  static async hashPassword(password: string): Promise<string> {
    return hashPassword(password, config.security.bcryptRounds);
  }

  static async comparePassword(password: string, hash: string): Promise<boolean> {
    return verifyPassword(password, hash);
  }

  static generateAccessToken(payload: TokenPayload): string {
    return jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn,
      jwtid: randomUUID(), // keeps tokens unique when one user signs in twice in the same second
    } as jwt.SignOptions);
  }

  static generateRefreshToken(payload: TokenPayload): string {
    return jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.refreshExpiresIn,
      jwtid: randomUUID(), // keeps tokens unique when one user signs in twice in the same second
    } as jwt.SignOptions);
  }

  static verifyAccessToken(token: string): TokenPayload {
    try {
      return jwt.verify(token, config.jwt.secret) as TokenPayload;
    } catch (error) {
      throw new UnauthorizedError('Invalid access token');
    }
  }

  static verifyRefreshToken(token: string): TokenPayload {
    try {
      return jwt.verify(token, config.jwt.secret) as TokenPayload;
    } catch (error) {
      throw new UnauthorizedError('Invalid refresh token');
    }
  }

  static async createSession(
    userId: string,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const user = await User.findById(userId).select('_id tenantId email').lean();

    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    const payload: TokenPayload = {
      userId: String(user._id),
      tenantId: String(user.tenantId),
      email: user.email,
    };

    const accessToken = this.generateAccessToken(payload);
    const refreshToken = this.generateRefreshToken(payload);

    await Session.create({
      userId: user._id,
      refreshToken,
      isValid: true,
      userAgent,
      ipAddress,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });

    return { accessToken, refreshToken };
  }

  static async refreshSession(
    refreshToken: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const payload = this.verifyRefreshToken(refreshToken);

    const session = await Session.findOne({
      refreshToken,
      isValid: true,
      expiresAt: { $gt: new Date() },
    });

    if (!session) {
      throw new UnauthorizedError('Invalid or expired session');
    }

    // Invalidate old session
    await Session.updateOne({ _id: session._id }, { isValid: false });

    // Create new session
    return this.createSession(payload.userId, session.userAgent || undefined, session.ipAddress || undefined);
  }

  static async revokeSession(refreshToken: string): Promise<void> {
    await Session.updateMany({ refreshToken }, { isValid: false });
  }

  static async revokeAllSessions(userId: string): Promise<void> {
    await Session.updateMany({ userId }, { isValid: false });
  }

  static async validateLogin(
    email: string,
    password: string,
    tenantId?: string,
  ): Promise<{ user: any; accessToken: string; refreshToken: string }> {
    const query: Record<string, unknown> = { email };
    if (tenantId) query.tenantId = tenantId;

    const user = await User.findOne(query)
      .populate('role')
      .populate({ path: 'tenant', select: 'name domain isActive' })
      .populate({
        path: 'employee',
        select: 'firstName lastName avatar departmentId',
        populate: { path: 'department', select: 'name' },
      });

    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedError('Account is not active');
    }

    if (!user.tenant || !user.tenant.isActive) {
      throw new UnauthorizedError('Tenant is not active');
    }

    const isValid = await this.comparePassword(password, user.passwordHash);
    if (!isValid) {
      await AuditLog.create({
        tenantId: user.tenantId,
        userId: user._id,
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        description: 'Failed login attempt',
      });

      throw new UnauthorizedError('Invalid email or password');
    }

    await User.updateOne({ _id: user._id }, { lastLoginAt: new Date() });

    const { accessToken, refreshToken } = await this.createSession(String(user._id));

    await AuditLog.create({
      tenantId: user.tenantId,
      userId: user._id,
      action: 'LOGIN',
      entityType: 'auth',
      description: 'Successful login',
    });

    const { passwordHash, ...userWithoutPassword } = user.toObject();
    return { user: userWithoutPassword, accessToken, refreshToken };
  }

  static async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await User.findById(userId);

    if (!user) {
      throw new BadRequestError('User not found');
    }

    const isValid = await this.comparePassword(currentPassword, user.passwordHash);
    if (!isValid) {
      throw new BadRequestError('Current password is incorrect');
    }

    const hashedPassword = await this.hashPassword(newPassword);

    await User.updateOne(
      { _id: user._id },
      { passwordHash: hashedPassword, passwordChangedAt: new Date() },
    );

    // Revoke all existing sessions
    await this.revokeAllSessions(String(user._id));

    await AuditLog.create({
      tenantId: user.tenantId,
      userId: user._id,
      action: 'PASSWORD_CHANGE',
      entityType: 'auth',
      description: 'Password changed',
    });
  }

  static generateRandomToken(length: number = 32): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let token = '';
    for (let i = 0; i < length; i++) {
      token += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return token;
  }
}

export default AuthService;
