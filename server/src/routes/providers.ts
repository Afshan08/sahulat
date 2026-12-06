import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  isCloudinaryConfigured,
  uploadDocumentToCloudinary,
} from '../config/cloudinary.js';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import { uploadProviderDocuments } from '../middleware/uploadMiddleware.js';
import {
  Availability,
  Provider,
  Service,
  type IProviderDocument,
} from '../models/index.js';
import { createAndEmitNotification } from '../realtime/socket.js';

const router = Router();

const applySchema = z.object({
  providerName: z
    .string()
    .trim()
    .min(2, 'Provider name must be at least 2 characters.')
    .max(100),
  serviceId: z.string().trim().min(1, 'Please select a service.'),
  areasServed: z.string().trim().min(2, 'Enter at least one area served.'),
  yearsExperience: z.coerce
    .number()
    .min(0, 'Experience cannot be negative.')
    .max(60),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters.')
    .max(1000),
  contactPhone: z
    .string()
    .trim()
    .min(7, 'Valid contact phone is required.')
    .max(30),
  contactEmail: z
    .string()
    .trim()
    .email('Valid contact email is required.')
    .toLowerCase(),
});

const verifySchema = z.object({
  status: z.enum(['Verified', 'Rejected']),
  rejectionReason: z.string().trim().max(500).optional(),
});

function parseAreas(raw: string): string[] {
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .map((v) => String(v).trim())
          .filter((v) => v.length > 0);
      }
    } catch {
      // Fallback to comma-splitting below
    }
  }
  return trimmed
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * Customer-facing list of Verified providers (filterable by category, serviceId, area, search).
 */
router.get('/', async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      res.status(503).json({
        message: 'Database is not connected. Check MONGODB_URI in server/.env.',
      });
      return;
    }

    const filter: Record<string, unknown> = {
      verificationStatus: 'Verified',
    };

    if (typeof req.query.category === 'string' && req.query.category.trim()) {
      filter.category = req.query.category.trim();
    }
    if (
      typeof req.query.serviceId === 'string' &&
      mongoose.isValidObjectId(req.query.serviceId)
    ) {
      filter.serviceId = req.query.serviceId;
    }
    if (typeof req.query.area === 'string' && req.query.area.trim()) {
      filter.areasServed = {
        $regex: req.query.area.trim(),
        $options: 'i',
      };
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const q = req.query.search.trim();
      filter.$or = [
        { providerName: { $regex: q, $options: 'i' } },
        { category: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
      ];
    }

    const providers = await Provider.find(filter)
      .populate('serviceId', 'category serviceName minPricePkr maxPricePkr')
      .sort({ ratingAvg: -1, yearsExperience: -1 });

    res.json({ providers });
  } catch (err) {
    next(err);
  }
});

/**
 * Provider retrieves their own application and verification status.
 */
router.get(
  '/me',
  requireAuth,
  requireRole('provider'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const provider = await Provider.findOne({
        userId: req.currentUser!._id,
      }).populate('serviceId', 'category serviceName minPricePkr maxPricePkr');

      res.json({ provider });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Provider submits or updates their onboarding application with Multer + Cloudinary documents.
 */
router.post(
  '/apply',
  requireAuth,
  requireRole('provider'),
  uploadProviderDocuments,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = applySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message:
            parsed.error.issues[0]?.message || 'Invalid provider application.',
        });
        return;
      }

      if (!mongoose.isValidObjectId(parsed.data.serviceId)) {
        res.status(400).json({ message: 'Invalid service selected.' });
        return;
      }

      const service = await Service.findById(parsed.data.serviceId);
      if (!service) {
        res.status(404).json({ message: 'Selected service does not exist.' });
        return;
      }

      const areas = parseAreas(parsed.data.areasServed);
      if (areas.length === 0) {
        res.status(400).json({ message: 'Please provide at least one area served.' });
        return;
      }

      const files = (req.files as Express.Multer.File[] | undefined) || [];
      const existingProvider = await Provider.findOne({
        userId: req.currentUser!._id,
      });

      if (files.length === 0 && (!existingProvider || existingProvider.documents.length === 0)) {
        res.status(400).json({
          message: 'Please upload at least one verification document (ID or certificate).',
        });
        return;
      }

      if (files.length > 0 && !isCloudinaryConfigured()) {
        res.status(503).json({
          message:
            'Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to server/.env to store uploaded documents.',
        });
        return;
      }

      const uploadedDocs: IProviderDocument[] = await Promise.all(
        files.map((file) => uploadDocumentToCloudinary(file))
      );

      const combinedDocuments = [
        ...(existingProvider?.documents ?? []),
        ...uploadedDocs,
      ];

      const provider = await Provider.findOneAndUpdate(
        { userId: req.currentUser!._id },
        {
          $set: {
            providerName: parsed.data.providerName,
            serviceId: service._id,
            category: service.category,
            areasServed: areas,
            yearsExperience: parsed.data.yearsExperience,
            description: parsed.data.description,
            contactPhone: parsed.data.contactPhone,
            contactEmail: parsed.data.contactEmail,
            documents: combinedDocuments,
            verificationStatus: 'Pending',
            rejectionReason: null,
            reviewedBy: null,
            reviewedAt: null,
          },
          $setOnInsert: {
            userId: req.currentUser!._id,
            joinedDate: new Date(),
          },
        },
        { upsert: true, new: true }
      ).populate('serviceId', 'category serviceName minPricePkr maxPricePkr');

      res.status(existingProvider ? 200 : 201).json({
        message: 'Provider application submitted for admin review.',
        provider,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Admin: list all provider applications (optional status filter).
 */
router.get(
  '/admin/list',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const filter: Record<string, unknown> = {};
      if (
        typeof req.query.status === 'string' &&
        ['Pending', 'Verified', 'Rejected'].includes(req.query.status)
      ) {
        filter.verificationStatus = req.query.status;
      }

      const providers = await Provider.find(filter)
        .populate('userId', 'name email area city phone')
        .populate('serviceId', 'category serviceName minPricePkr maxPricePkr')
        .sort({ createdAt: -1 });

      res.json({ providers });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Admin: verify or reject a provider application and persist notification.
 */
router.patch(
  '/admin/:id/verify',
  requireAuth,
  requireRole('admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        res.status(400).json({ message: 'Invalid provider ID.' });
        return;
      }

      const parsed = verifySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message:
            parsed.error.issues[0]?.message || 'Invalid verification payload.',
        });
        return;
      }

      const provider = await Provider.findById(id);
      if (!provider) {
        res.status(404).json({ message: 'Provider application not found.' });
        return;
      }

      provider.verificationStatus = parsed.data.status;
      provider.rejectionReason =
        parsed.data.status === 'Rejected'
          ? parsed.data.rejectionReason || 'Documents did not meet verification criteria.'
          : null;
      provider.reviewedBy = req.currentUser!._id;
      provider.reviewedAt = new Date();
      await provider.save();

      await createAndEmitNotification({
        recipientId: provider.userId,
        type:
          parsed.data.status === 'Verified'
            ? 'PROVIDER_VERIFIED'
            : 'PROVIDER_REJECTED',
        title:
          parsed.data.status === 'Verified'
            ? 'Provider Application Approved'
            : 'Provider Application Rejected',
        message:
          parsed.data.status === 'Verified'
            ? 'Congratulations! Your Sahulat provider profile is now Verified and visible to customers.'
            : `Your provider application was rejected: ${provider.rejectionReason}`,
      });

      const populated = await Provider.findById(provider._id)
        .populate('userId', 'name email area city phone')
        .populate('serviceId', 'category serviceName minPricePkr maxPricePkr');

      res.json({
        message: `Provider marked as ${parsed.data.status}.`,
        provider: populated,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Provider: view own availability slots.
 */
router.get(
  '/me/availability',
  requireAuth,
  requireRole('provider'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const provider = await Provider.findOne({ userId: req.currentUser!._id });
      if (!provider) {
        res.json({ slots: [] });
        return;
      }
      const slots = await Availability.find({ providerId: provider._id }).sort({
        date: 1,
        slot: 1,
      });
      res.json({ slots });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Provider: add an availability slot.
 */
router.post(
  '/me/availability',
  requireAuth,
  requireRole('provider'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD.'),
        slot: z.string().trim().min(2).max(50),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid availability slot.',
        });
        return;
      }

      const provider = await Provider.findOne({ userId: req.currentUser!._id });
      if (!provider) {
        res.status(404).json({ message: 'Submit a provider application first.' });
        return;
      }

      const slot = await Availability.findOneAndUpdate(
        {
          providerId: provider._id,
          date: parsed.data.date,
          slot: parsed.data.slot,
        },
        {
          $setOnInsert: {
            providerId: provider._id,
            date: parsed.data.date,
            slot: parsed.data.slot,
            isBooked: false,
          },
        },
        { upsert: true, new: true }
      );

      res.status(201).json({ slot });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Customer-facing: fetch open availability slots for a verified provider.
 */
router.get('/:id/availability', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      res.status(400).json({ message: 'Invalid provider ID.' });
      return;
    }

    const slots = await Availability.find({
      providerId: id,
      isBooked: false,
    }).sort({ date: 1, slot: 1 });

    res.json({ slots });
  } catch (err) {
    next(err);
  }
});

export default router;
