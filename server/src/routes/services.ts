import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  requireAuth,
  requireRole,
} from '../middleware/authMiddleware.js';
import { Service } from '../models/Service.js';

const router = Router();

const createServiceSchema = z
  .object({
    category: z.string().trim().min(2, 'Category is required.').max(80),
    serviceName: z.string().trim().min(2, 'Service name is required.').max(120),
    description: z.string().trim().max(500).default(''),
    minPricePkr: z.coerce.number().min(0, 'Minimum price must be 0 or more.'),
    maxPricePkr: z.coerce.number().min(0, 'Maximum price must be 0 or more.'),
  })
  .refine((data) => data.maxPricePkr >= data.minPricePkr, {
    message: 'Maximum price must be greater than or equal to minimum price.',
  });

router.get('/', async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      res.status(503).json({
        message: 'Database is not connected. Check MONGODB_URI in server/.env.',
      });
      return;
    }

    const filter: Record<string, unknown> = { isActive: true };
    if (typeof req.query.category === 'string' && req.query.category.trim()) {
      filter.category = req.query.category.trim();
    }

    const services = await Service.find(filter).sort({ category: 1, serviceName: 1 });
    res.json({ services });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const parsed = createServiceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid service data.',
        });
        return;
      }

      const existing = await Service.findOne({
        category: parsed.data.category,
        serviceName: parsed.data.serviceName,
      });
      if (existing) {
        res.status(409).json({
          message: 'A service with this category and name already exists.',
        });
        return;
      }

      const service = await Service.create(parsed.data);
      res.status(201).json({ message: 'Service created.', service });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
