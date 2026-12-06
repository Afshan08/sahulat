import { Router } from 'express';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import {
  Booking,
  Notification,
  Payment,
  Provider,
  Service,
  User,
} from '../models/index.js';

const router = Router();

/**
 * Customer-only overview endpoint (live MongoDB counts & wallet balance).
 */
router.get(
  '/customer/overview',
  requireAuth,
  requireRole('customer'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.currentUser!._id;
      const [totalBookings, activeBookings, unreadNotifications, activeServices] =
        await Promise.all([
          Booking.countDocuments({ customerId: userId }),
          Booking.countDocuments({
            customerId: userId,
            status: { $in: ['Requested', 'Accepted', 'On the way', 'In Progress'] },
          }),
          Notification.countDocuments({ recipientId: userId, isRead: false }),
          Service.countDocuments({ isActive: true }),
        ]);

      res.json({
        role: 'customer',
        walletBalancePkr: req.currentUser!.walletBalancePkr,
        totalBookings,
        activeBookings,
        unreadNotifications,
        activeServices,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Provider-only overview endpoint (live verification status & job counts).
 */
router.get(
  '/provider/overview',
  requireAuth,
  requireRole('provider'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.currentUser!._id;
      const provider = await Provider.findOne({ userId }).populate(
        'serviceId',
        'category serviceName minPricePkr maxPricePkr'
      );

      const [assignedBookings, activeJobs, unreadNotifications] = await Promise.all([
        provider ? Booking.countDocuments({ providerId: provider._id }) : Promise.resolve(0),
        provider
          ? Booking.countDocuments({
              providerId: provider._id,
              status: { $in: ['Requested', 'Accepted', 'On the way', 'In Progress'] },
            })
          : Promise.resolve(0),
        Notification.countDocuments({ recipientId: userId, isRead: false }),
      ]);

      res.json({
        role: 'provider',
        hasApplication: Boolean(provider),
        verificationStatus: provider?.verificationStatus ?? null,
        providerProfile: provider,
        assignedBookings,
        activeJobs,
        unreadNotifications,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Admin-only overview endpoint (live marketplace counts & simulated revenue).
 */
router.get(
  '/admin/overview',
  requireAuth,
  requireRole('admin'),
  async (_req: AuthenticatedRequest, res, next) => {
    try {
      const [
        totalUsers,
        pendingProviders,
        verifiedProviders,
        totalServices,
        totalBookings,
        revenueAgg,
      ] = await Promise.all([
        User.countDocuments(),
        Provider.countDocuments({ verificationStatus: 'Pending' }),
        Provider.countDocuments({ verificationStatus: 'Verified' }),
        Service.countDocuments({ isActive: true }),
        Booking.countDocuments(),
        Payment.aggregate<{ totalRevenuePkr: number }>([
          { $match: { status: 'Succeeded' } },
          { $group: { _id: null, totalRevenuePkr: { $sum: '$amountPkr' } } },
        ]),
      ]);

      res.json({
        role: 'admin',
        totalUsers,
        pendingProviders,
        verifiedProviders,
        totalServices,
        totalBookings,
        simulatedRevenuePkr: revenueAgg[0]?.totalRevenuePkr ?? 0,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
