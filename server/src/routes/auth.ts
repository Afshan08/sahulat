import bcrypt from 'bcryptjs';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import { User } from '../models/User.js';
import {
  clearAuthCookie,
  serializeUser,
  setAuthCookie,
  signAuthToken,
  verifyAdminInviteCode,
} from '../utils/auth.js';
import { getClientIp } from '../utils/ip.js';

const router = Router();

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
  email: z.string().trim().email('Please enter a valid email address.').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must be 128 characters or fewer.'),
  role: z.enum(['customer', 'provider', 'admin']).default('customer'),
  adminInviteCode: z.string().optional(),
  phone: z.string().trim().max(30).optional(),
  area: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  preferredLanguage: z.string().trim().max(40).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').toLowerCase(),
  password: z.string().min(1, 'Password is required.'),
});

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  area: z.string().trim().max(100).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  preferredLanguage: z.string().trim().max(40).optional(),
});

router.use(async (_req, res, next) => {
  if (mongoose.connection.readyState === 2) {
    try {
      await mongoose.connection.asPromise();
    } catch {
      // Handled by the readyState check below
    }
  }

  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({
      message: 'Database is not connected. Check MONGODB_URI in server/.env.',
    });
    return;
  }
  next();
});

router.post('/signup', async (req, res, next) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid signup input.',
      });
      return;
    }

    const {
      name,
      email,
      password,
      role,
      adminInviteCode,
      phone,
      area,
      city,
      preferredLanguage,
    } = parsed.data;

    if (role === 'admin' && !verifyAdminInviteCode(adminInviteCode)) {
      res.status(403).json({
        message: 'A valid admin invite code is required to register as admin.',
      });
      return;
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      res.status(409).json({ message: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const now = new Date();
    const clientIp = getClientIp(req);

    const user = await User.create({
      name,
      email,
      passwordHash,
      role,
      phone: phone || null,
      area: area || null,
      city: city || null,
      preferredLanguage: preferredLanguage || 'English',
      signupDate: now,
      firstLoggedInAt: now,
      lastLoggedInAt: now,
      lastLoginIp: clientIp,
    });

    const token = signAuthToken(user._id.toString(), user.role);
    setAuthCookie(res, token);

    res.status(201).json({
      message: 'Account created successfully.',
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid login input.',
      });
      return;
    }

    const { email, password } = parsed.data;
    const user = await User.findOne({ email }).select('+passwordHash');

    if (!user) {
      res.status(401).json({ message: 'Invalid email or password.' });
      return;
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      res.status(401).json({ message: 'Invalid email or password.' });
      return;
    }

    const now = new Date();
    if (!user.firstLoggedInAt) {
      user.firstLoggedInAt = now;
    }
    user.lastLoggedInAt = now;
    user.lastLoginIp = getClientIp(req);
    await user.save();

    const token = signAuthToken(user._id.toString(), user.role);
    setAuthCookie(res, token);

    res.json({
      message: 'Logged in successfully.',
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ message: 'Logged out successfully.' });
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.currentUser!;
  res.json({ user: serializeUser(user) });
});

router.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid profile update.',
      });
      return;
    }

    const user = req.currentUser!;
    const { name, phone, area, city, preferredLanguage } = parsed.data;
    if (name !== undefined) user.name = name;
    if (phone !== undefined) user.phone = phone;
    if (area !== undefined) user.area = area;
    if (city !== undefined) user.city = city;
    if (preferredLanguage !== undefined) user.preferredLanguage = preferredLanguage;

    await user.save();
    res.json({ message: 'Profile updated.', user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});

export default router;
