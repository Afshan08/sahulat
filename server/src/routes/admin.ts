import { Router } from 'express';
import { z } from 'zod';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import {
  Booking,
  CustomerRequest,
  Payment,
  Provider,
  Service,
  User,
  generateSupportTicketId,
} from '../models/index.js';

const router = Router();

const createCustomerRequestSchema = z.object({
  customerName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  bookingTrackingId: z.string().trim().max(40).optional(),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(5).max(3000),
});

/**
 * Admin Marketplace Analytics using real MongoDB aggregation pipelines.
 */
router.get(
  '/analytics',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const areaFilter =
        typeof req.query.area === 'string' && req.query.area.trim()
          ? req.query.area.trim()
          : null;
      const statusFilter =
        typeof req.query.status === 'string' && req.query.status.trim()
          ? req.query.status.trim()
          : null;

      const bookingMatch: Record<string, unknown> = {};
      if (areaFilter) {
        bookingMatch.area = { $regex: areaFilter, $options: 'i' };
      }
      if (statusFilter) {
        bookingMatch.status = statusFilter;
      }

      const [
        totalUsers,
        totalServices,
        providerCounts,
        totalBookings,
        bookingsByStatus,
        bookingsByCategory,
        bookingsByArea,
        revenueSummary,
        recentRequests,
      ] = await Promise.all([
        User.countDocuments(),
        Service.countDocuments({ isActive: true }),
        Provider.aggregate<{ _id: string; count: number }>([
          { $group: { _id: '$verificationStatus', count: { $sum: 1 } } },
        ]),
        Booking.countDocuments(bookingMatch),
        Booking.aggregate<{ status: string; count: number; totalQuotedPkr: number }>([
          { $match: bookingMatch },
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
              totalQuotedPkr: { $sum: '$quotedPricePkr' },
            },
          },
          { $project: { _id: 0, status: '$_id', count: 1, totalQuotedPkr: 1 } },
          { $sort: { count: -1 } },
        ]),
        Booking.aggregate<{ category: string; count: number; totalQuotedPkr: number }>([
          { $match: bookingMatch },
          {
            $lookup: {
              from: 'services',
              localField: 'serviceId',
              foreignField: '_id',
              as: 'service',
            },
          },
          { $unwind: { path: '$service', preserveNullAndEmptyArrays: true } },
          {
            $group: {
              _id: { $ifNull: ['$service.category', 'Uncategorized'] },
              count: { $sum: 1 },
              totalQuotedPkr: { $sum: '$quotedPricePkr' },
            },
          },
          { $project: { _id: 0, category: '$_id', count: 1, totalQuotedPkr: 1 } },
          { $sort: { count: -1 } },
        ]),
        Booking.aggregate<{ area: string; count: number; totalQuotedPkr: number }>([
          { $match: bookingMatch },
          {
            $group: {
              _id: '$area',
              count: { $sum: 1 },
              totalQuotedPkr: { $sum: '$quotedPricePkr' },
            },
          },
          { $project: { _id: 0, area: '$_id', count: 1, totalQuotedPkr: 1 } },
          { $sort: { count: -1 } },
          { $limit: 15 },
        ]),
        Payment.aggregate<{ totalRevenuePkr: number; count: number }>([
          { $match: { status: 'Succeeded' } },
          {
            $group: {
              _id: null,
              totalRevenuePkr: { $sum: '$amountPkr' },
              count: { $sum: 1 },
            },
          },
        ]),
        CustomerRequest.find().sort({ submittedAt: -1 }).limit(10),
      ]);

      const providerMap = new Map(providerCounts.map((p) => [p._id, p.count]));

      res.json({
        summary: {
          totalUsers,
          totalServices,
          totalBookings,
          pendingProviders: providerMap.get('Pending') ?? 0,
          verifiedProviders: providerMap.get('Verified') ?? 0,
          rejectedProviders: providerMap.get('Rejected') ?? 0,
          simulatedRevenuePkr: revenueSummary[0]?.totalRevenuePkr ?? 0,
          paidTransactionsCount: revenueSummary[0]?.count ?? 0,
        },
        bookingsByStatus,
        bookingsByCategory,
        bookingsByArea,
        recentRequests,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Customer support ticket submission (maps to `Customer Request` in new_task.md).
 */
router.post(
  '/support-requests',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createCustomerRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message:
            parsed.error.issues[0]?.message || 'Invalid support request.',
        });
        return;
      }

      let bookingId = null;
      if (parsed.data.bookingTrackingId) {
        const booking = await Booking.findOne({
          trackingNumber: parsed.data.bookingTrackingId.toUpperCase(),
        });
        bookingId = booking?._id ?? null;
      }

      const ticketId = await generateSupportTicketId();

      const ticket = await CustomerRequest.create({
        ticketId,
        customerName: parsed.data.customerName,
        email: parsed.data.email,
        bookingTrackingId: parsed.data.bookingTrackingId || null,
        bookingId,
        userId: req.currentUser!._id,
        subject: parsed.data.subject,
        message: parsed.data.message,
        submittedAt: new Date(),
      });

      res.status(201).json({
        message: `Support request ${ticketId} submitted.`,
        request: ticket,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
