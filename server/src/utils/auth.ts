import crypto from 'node:crypto';
import type { Response } from 'express';
import jwt from 'jsonwebtoken';
import type { IUser, UserRole } from '../models/User.js';

export const AUTH_COOKIE_NAME = 'auth_token';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getJwtSecret(): string {
  return process.env.JWT_SECRET || 'dev-fallback-secret-change-in-env';
}

export interface AuthTokenPayload {
  userId: string;
  role?: UserRole;
}

export function signAuthToken(userId: string, role: UserRole): string {
  return jwt.sign({ userId, role }, getJwtSecret(), { expiresIn: '7d' });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  return jwt.verify(token, getJwtSecret()) as AuthTokenPayload;
}

/**
 * Constant-time check for the admin registration invite code.
 */
export function verifyAdminInviteCode(providedCode: string | undefined): boolean {
  const expected = process.env.ADMIN_INVITE_CODE?.trim();
  if (!expected || !providedCode) {
    return false;
  }
  const a = Buffer.from(providedCode.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: TOKEN_TTL_MS,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

export function serializeUser(user: IUser) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    walletBalancePkr: user.walletBalancePkr,
    phone: user.phone ?? null,
    area: user.area ?? null,
    city: user.city ?? null,
    firstLoggedInAt: user.firstLoggedInAt,
    lastLoggedInAt: user.lastLoggedInAt,
    lastLoginIp: user.lastLoginIp,
    createdAt: user.createdAt,
  };
}
