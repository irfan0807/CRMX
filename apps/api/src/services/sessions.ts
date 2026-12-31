import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { Request } from 'express';
import { Types } from 'mongoose';
import { config } from '../config';
import { db } from '../config/database';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface Person { _id: unknown; email: string; tenantId: unknown }

function sign(person: Person, roleName: string, sessionId: string) {
  const claims = {
    sub: String(person._id),
    email: person.email,
    tenantId: String(person.tenantId),
    role: roleName,
    sid: sessionId, // the session this token belongs to; ending the session ends the token
  };
  // jwtid keeps tokens unique when one user signs in twice in the same second
  const token = (typ: string, expiresIn: string) =>
    jwt.sign({ ...claims, typ }, config.jwt.secret, { expiresIn, jwtid: randomUUID() } as jwt.SignOptions);
  return { accessToken: token('access', config.jwt.expiresIn), refreshToken: token('refresh', config.jwt.refreshExpiresIn) };
}

/** Starts a session and returns its tokens. */
export async function startSession(person: Person, roleName: string, req: Request) {
  const _id = new Types.ObjectId();
  const tokens = sign(person, roleName, String(_id));
  await db.Session.create({
    _id,
    userId: person._id as any,
    refreshToken: tokens.refreshToken,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
  });
  return tokens;
}

/** Swaps a refresh token for a new pair. Null when another request has already used it. */
export async function renewSession(sessionId: unknown, usedRefreshToken: string, person: Person, roleName: string) {
  const tokens = sign(person, roleName, String(sessionId));
  const moved = await db.Session.updateOne(
    { _id: sessionId as any, refreshToken: usedRefreshToken },
    { refreshToken: tokens.refreshToken, expiresAt: new Date(Date.now() + SESSION_TTL_MS) },
  );
  return moved.matchedCount ? tokens : null;
}

export async function sessionIsOpen(sessionId: unknown, userId: string): Promise<boolean> {
  if (!Types.ObjectId.isValid(String(sessionId || ''))) return false;
  return Boolean(await db.Session.exists({ _id: String(sessionId), userId, isValid: true, expiresAt: { $gt: new Date() } }));
}

export async function endSession(sessionId: string | undefined, userId: string) {
  if (sessionId) await db.Session.deleteOne({ _id: sessionId, userId });
}

export async function endAllSessions(userId: unknown) {
  await db.Session.deleteMany({ userId: userId as any });
}
