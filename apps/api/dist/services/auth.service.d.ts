interface TokenPayload {
    userId: string;
    tenantId: string;
    email: string;
}
export declare class AuthService {
    static hashPassword(password: string): Promise<string>;
    static comparePassword(password: string, hash: string): Promise<boolean>;
    static generateAccessToken(payload: TokenPayload): string;
    static generateRefreshToken(payload: TokenPayload): string;
    static verifyAccessToken(token: string): TokenPayload;
    static verifyRefreshToken(token: string): TokenPayload;
    static createSession(userId: string, userAgent?: string, ipAddress?: string): Promise<{
        accessToken: string;
        refreshToken: string;
    }>;
    static refreshSession(refreshToken: string): Promise<{
        accessToken: string;
        refreshToken: string;
    }>;
    static revokeSession(refreshToken: string): Promise<void>;
    static revokeAllSessions(userId: string): Promise<void>;
    static validateLogin(email: string, password: string, tenantId?: string): Promise<{
        user: any;
        accessToken: string;
        refreshToken: string;
    }>;
    static changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void>;
    static generateRandomToken(length?: number): string;
}
export default AuthService;
//# sourceMappingURL=auth.service.d.ts.map