import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import {
  Availability,
  Provider,
  ProviderGig,
  Service,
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
 * Provider submits or updates their onboarding application.
 */
router.post(
  '/apply',
  requireAuth,
  requireRole('provider'),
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

      res.status(200).json({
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

const createGigSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(120),
  serviceId: z.string().trim().min(1, 'Please select a service.'),
  description: z
    .string()
    .trim()
    .min(5, 'Description must be at least 5 characters.')
    .max(1000),
  pricePkr: z.coerce.number().min(0, 'Price must be 0 or greater.'),
  areasServed: z.string().trim().min(2, 'Enter at least one area served.'),
});

/**
 * Customer-facing: list active service gigs from Verified providers.
 */
router.get('/gigs', async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = { isActive: true };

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
      filter.areasServed = { $regex: req.query.area.trim(), $options: 'i' };
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const q = req.query.search.trim();
      filter.$or = [
        { title: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
        { category: { $regex: q, $options: 'i' } },
      ];
    }

    const gigs = await ProviderGig.find(filter)
      .populate({
        path: 'providerId',
        match: { verificationStatus: 'Verified' },
        select:
          'providerName category areasServed yearsExperience ratingAvg ratingCount verificationStatus',
      })
      .populate('serviceId', 'category serviceName minPricePkr maxPricePkr')
      .sort({ createdAt: -1 });

    res.json({ gigs: gigs.filter((g) => g.providerId !== null) });
  } catch (err) {
    next(err);
  }
});

/**
 * Provider retrieves their own service gigs.
 */
router.get(
  '/me/gigs',
  requireAuth,
  requireRole('provider'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const gigs = await ProviderGig.find({ userId: req.currentUser!._id })
        .populate('serviceId', 'category serviceName minPricePkr maxPricePkr')
        .sort({ createdAt: -1 });
      res.json({ gigs });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Provider creates a new service gig (allowing multiple services/gigs per provider account).
 */
router.post(
  '/me/gigs',
  requireAuth,
  requireRole('provider'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createGigSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid gig input.',
        });
        return;
      }

      const provider = await Provider.findOne({ userId: req.currentUser!._id });
      if (!provider) {
        res.status(400).json({
          message: 'Please submit your Provider Profile first before creating gigs.',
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
        res.status(400).json({ message: 'Please enter at least one area served.' });
        return;
      }

      const gig = await ProviderGig.create({
        providerId: provider._id,
        userId: req.currentUser!._id,
        serviceId: service._id,
        title: parsed.data.title,
        category: service.category,
        description: parsed.data.description,
        pricePkr: parsed.data.pricePkr,
        areasServed: areas,
        isActive: true,
      });

      const populated = await ProviderGig.findById(gig._id).populate(
        'serviceId',
        'category serviceName minPricePkr maxPricePkr'
      );

      res.status(201).json({
        message: `Service gig "${gig.title}" published.`,
        gig: populated,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Provider deletes one of their service gigs.
 */
router.delete(
  '/me/gigs/:gigId',
  requireAuth,
  requireRole('provider'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { gigId } = req.params;
      if (!mongoose.isValidObjectId(gigId)) {
        res.status(400).json({ message: 'Invalid gig ID.' });
        return;
      }

      const deleted = await ProviderGig.findOneAndDelete({
        _id: gigId,
        userId: req.currentUser!._id,
      });

      if (!deleted) {
        res.status(404).json({ message: 'Gig not found.' });
        return;
      }

      res.json({ message: 'Gig removed.' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
