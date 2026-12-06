import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { User, type IUser, type UserRole } from '../models/User.js';
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../utils/auth.js';

export interface AuthenticatedRequest extends Request {
  userId?: string;
  userRole?: UserRole;
  currentUser?: IUser;
}

export function extractAuthToken(req: Request): string | undefined {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : undefined;

  return cookieToken || bearerToken;
}

/**
 * Step 1 (Authentication): Verifies JWT from cookie or Bearer header,
 * ensures MongoDB is connected, and loads the authoritative user record & role.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractAuthToken(req);

  if (!token) {
    res.status(401).json({ message: 'Authentication required.' });
    return;
  }

  let payload: { userId: string };
  try {
    payload = verifyAuthToken(token);
  } catch {
    res.status(401).json({ message: 'Invalid or expired session.' });
    return;
  }

  if (mongoose.connection.readyState === 2) {
    try {
      await mongoose.connection.asPromise();
    } catch {
      // Handled below
    }
  }

  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({
      message: 'Database is not connected. Check MONGODB_URI in server/.env.',
    });
    return;
  }

  try {
    const user = await User.findById(payload.userId);
    if (!user) {
      res.status(401).json({ message: 'User account not found.' });
      return;
    }

    req.userId = user._id.toString();
    req.userRole = user.role;
    req.currentUser = user;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Step 2 (Authorization / RBAC): Ensures the authenticated user's role
 * matches one of the allowed roles for the route.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.userRole) {
      res.status(401).json({ message: 'Authentication required.' });
      return;
    }

    if (!allowedRoles.includes(req.userRole)) {
      res.status(403).json({
        message: `Forbidden: requires ${allowedRoles.join(' or ')} role.`,
      });
      return;
    }

    next();
  };
}

/**
 * Resource ownership guard: ensures non-admins can only act on their own resources.
 */
export function isOwnerOrAdmin(
  req: AuthenticatedRequest,
  ownerUserId: string
): boolean {
  if (req.userRole === 'admin') return true;
  return Boolean(req.userId && req.userId === ownerUserId);
}
