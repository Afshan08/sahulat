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
  BOOKING_STATUSES,
  BOOKING_TRANSITIONS,
  Booking,
  BookingHistory,
  Payment,
  Provider,
  Review,
  Service,
  User,
  generateBookingTrackingNumber,
  type BookingStatus,
} from '../models/index.js';
import {
  createAndEmitNotification,
  emitBookingEvent,
} from '../realtime/socket.js';

const router = Router();

const createBookingSchema = z.object({
  providerId: z.string().trim().min(1, 'Provider is required.'),
  serviceId: z.string().trim().min(1).optional(),
  scheduledFor: z.string().trim().min(1, 'Scheduled date/time is required.'),
  area: z.string().trim().min(2, 'Area is required.').max(100),
  address: z.string().trim().min(5, 'Full address is required.').max(300),
  quotedPricePkr: z.coerce.number().min(0).optional(),
  notes: z.string().trim().max(500).optional(),
  slotId: z.string().trim().optional(),
});

const statusUpdateSchema = z.object({
  status: z.enum(BOOKING_STATUSES),
  note: z.string().trim().max(300).optional(),
});

const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).default(''),
});

async function populateBooking(bookingId: mongoose.Types.ObjectId | string) {
  return Booking.findById(bookingId)
    .populate('customerId', 'name email phone area city')
    .populate({
      path: 'providerId',
      select:
        'providerName category contactPhone contactEmail verificationStatus userId ratingAvg',
    })
    .populate('serviceId', 'category serviceName minPricePkr maxPricePkr');
}

async function resolveBookingAccess(
  req: AuthenticatedRequest,
  idOrTracking: string
) {
  const query = mongoose.isValidObjectId(idOrTracking)
    ? { _id: idOrTracking }
    : { trackingNumber: idOrTracking.toUpperCase() };

  const booking = await Booking.findOne(query);
  if (!booking) {
    return { status: 404 as const, message: 'Booking not found.' };
  }

  const userId = req.currentUser!._id.toString();
  const role = req.userRole!;

  if (role === 'admin') {
    return { status: 200 as const, booking, provider: null };
  }

  if (role === 'customer') {
    if (booking.customerId.toString() !== userId) {
      return {
        status: 403 as const,
        message: 'Forbidden: you can only access your own bookings.',
      };
    }
    return { status: 200 as const, booking, provider: null };
  }

  const provider = await Provider.findOne({ userId });
  if (!provider || booking.providerId.toString() !== provider._id.toString()) {
    return {
      status: 403 as const,
      message: 'Forbidden: this booking is not assigned to your provider profile.',
    };
  }

  return { status: 200 as const, booking, provider };
}

/**
 * Customer creates a booking (status: Requested) + initial append-only history + Socket.IO alert.
 */
router.post(
  '/',
  requireAuth,
  requireRole('customer'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createBookingSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid booking input.',
        });
        return;
      }

      const {
        providerId,
        serviceId,
        scheduledFor,
        area,
        address,
        quotedPricePkr,
        notes,
        slotId,
      } = parsed.data;

      if (!mongoose.isValidObjectId(providerId)) {
        res.status(400).json({ message: 'Invalid provider ID.' });
        return;
      }

      const provider = await Provider.findById(providerId);
      if (!provider) {
        res.status(404).json({ message: 'Provider not found.' });
        return;
      }

      if (provider.verificationStatus !== 'Verified') {
        res.status(400).json({
          message: 'Bookings can only be created with Verified providers.',
        });
        return;
      }

      const targetServiceId = serviceId || provider.serviceId.toString();
      if (!mongoose.isValidObjectId(targetServiceId)) {
        res.status(400).json({ message: 'Invalid service ID.' });
        return;
      }

      const service = await Service.findById(targetServiceId);
      if (!service || !service.isActive) {
        res.status(404).json({ message: 'Selected service is unavailable.' });
        return;
      }

      const scheduledDate = new Date(scheduledFor);
      if (Number.isNaN(scheduledDate.getTime())) {
        res.status(400).json({ message: 'Invalid scheduled date/time.' });
        return;
      }

      const price = quotedPricePkr ?? service.minPricePkr;
      if (price < service.minPricePkr || price > service.maxPricePkr) {
        res.status(400).json({
          message: `Quoted price must be between Rs. ${service.minPricePkr} and Rs. ${service.maxPricePkr}.`,
        });
        return;
      }

      if (slotId) {
        if (!mongoose.isValidObjectId(slotId)) {
          res.status(400).json({ message: 'Invalid availability slot ID.' });
          return;
        }
        const reservedSlot = await Availability.findOneAndUpdate(
          { _id: slotId, providerId: provider._id, isBooked: false },
          { $set: { isBooked: true } },
          { new: true }
        );
        if (!reservedSlot) {
          res.status(409).json({
            message: 'Selected availability slot is no longer available.',
          });
          return;
        }
      }

      const trackingNumber = await generateBookingTrackingNumber();

      const booking = await Booking.create({
        trackingNumber,
        customerId: req.currentUser!._id,
        providerId: provider._id,
        serviceId: service._id,
        area,
        address,
        bookedAt: new Date(),
        scheduledFor: scheduledDate,
        status: 'Requested',
        quotedPricePkr: price,
        channel: 'web',
        notes: notes || '',
      });

      if (slotId) {
        await Availability.findByIdAndUpdate(slotId, {
          $set: { bookingId: booking._id },
        });
      }

      await BookingHistory.create({
        bookingId: booking._id,
        oldStatus: null,
        newStatus: 'Requested',
        changedBy: req.currentUser!._id,
        note: 'Booking requested by customer',
        changedAt: new Date(),
      });

      const populated = await populateBooking(booking._id);

      await createAndEmitNotification({
        recipientId: provider.userId,
        type: 'BOOKING_CREATED',
        title: `New Booking ${trackingNumber}`,
        message: `${req.currentUser!.name} requested ${service.serviceName} in ${area} (Rs. ${price.toLocaleString()}).`,
        relatedBookingId: booking._id,
      });

      emitBookingEvent(
        [req.currentUser!._id, provider.userId],
        'booking:created',
        { booking: populated }
      );

      res.status(201).json({
        message: `Booking ${trackingNumber} created.`,
        booking: populated,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * RBAC-scoped bookings list (customer's own, provider's assigned, or admin's all with filters).
 */
router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const filter: Record<string, unknown> = {};
    const role = req.userRole!;

    if (role === 'customer') {
      filter.customerId = req.currentUser!._id;
    } else if (role === 'provider') {
      const provider = await Provider.findOne({ userId: req.currentUser!._id });
      if (!provider) {
        res.json({ bookings: [] });
        return;
      }
      filter.providerId = provider._id;
    }

    if (
      typeof req.query.status === 'string' &&
      BOOKING_STATUSES.includes(req.query.status as BookingStatus)
    ) {
      filter.status = req.query.status;
    }

    if (typeof req.query.area === 'string' && req.query.area.trim()) {
      filter.area = { $regex: req.query.area.trim(), $options: 'i' };
    }

    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const q = req.query.search.trim();
      filter.$or = [
        { trackingNumber: { $regex: q, $options: 'i' } },
        { area: { $regex: q, $options: 'i' } },
        { address: { $regex: q, $options: 'i' } },
      ];
    }

    const rawLimit = Number(req.query.limit);
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, 500)
        : role === 'admin'
        ? 100
        : 200;

    const bookings = await Booking.find(filter)
      .populate('customerId', 'name email phone area city')
      .populate({
        path: 'providerId',
        select:
          'providerName category contactPhone verificationStatus userId ratingAvg',
      })
      .populate('serviceId', 'category serviceName minPricePkr maxPricePkr')
      .sort({ createdAt: -1 })
      .limit(limit);

    res.json({ bookings });
  } catch (err) {
    next(err);
  }
});

/**
 * Retrieve a single booking + append-only history + linked payment/review.
 */
router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const access = await resolveBookingAccess(req, String(req.params.id));
    if (access.status !== 200) {
      res.status(access.status).json({ message: access.message });
      return;
    }

    const [booking, history, payment, review] = await Promise.all([
      populateBooking(access.booking._id),
      BookingHistory.find({ bookingId: access.booking._id })
        .populate('changedBy', 'name role email')
        .sort({ changedAt: 1 }),
      Payment.findOne({ bookingId: access.booking._id, status: 'Succeeded' }),
      Review.findOne({ bookingId: access.booking._id }),
    ]);

    res.json({ booking, history, payment, review });
  } catch (err) {
    next(err);
  }
});

/**
 * Transition booking status with strict RBAC & state-machine validation + append-only history.
 */
router.patch(
  '/:id/status',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = statusUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message:
            parsed.error.issues[0]?.message || 'Invalid booking status payload.',
        });
        return;
      }

      const access = await resolveBookingAccess(req, String(req.params.id));
      if (access.status !== 200) {
        res.status(access.status).json({ message: access.message });
        return;
      }

      const booking = access.booking;
      const oldStatus = booking.status;
      const newStatus = parsed.data.status;

      if (oldStatus === newStatus) {
        res.status(400).json({
          message: `Booking is already in "${oldStatus}" status.`,
        });
        return;
      }

      if (req.userRole === 'customer') {
        if (newStatus === 'Cancelled' && booking.paymentStatus === 'Paid') {
          res.status(400).json({
            message:
              'Paid bookings cannot be cancelled by the customer. If the provider cancels, your payment is automatically refunded to your wallet.',
          });
          return;
        }
        const customerAllowed =
          newStatus === 'Cancelled' &&
          (oldStatus === 'Requested' || oldStatus === 'Accepted');
        if (!customerAllowed) {
          res.status(403).json({
            message:
              'Customers can only cancel Requested or Accepted bookings.',
          });
          return;
        }
      }

      const allowedNext = BOOKING_TRANSITIONS[oldStatus];
      if (!allowedNext.includes(newStatus)) {
        res.status(400).json({
          message: `Invalid status transition from "${oldStatus}" to "${newStatus}". Allowed next: ${
            allowedNext.length ? allowedNext.join(', ') : 'none (terminal status)'
          }.`,
        });
        return;
      }

      let refundedAmountPkr = 0;
      if (newStatus === 'Cancelled' && booking.paymentStatus === 'Paid') {
        const succeededPayment = await Payment.findOne({
          bookingId: booking._id,
          status: 'Succeeded',
        });
        if (succeededPayment) {
          await User.findByIdAndUpdate(booking.customerId, {
            $inc: { walletBalancePkr: succeededPayment.amountPkr },
          });
          succeededPayment.status = 'Refunded';
          await succeededPayment.save();
          refundedAmountPkr = succeededPayment.amountPkr;
        }
        booking.paymentStatus = 'Refunded';
      }

      booking.status = newStatus;
      if (newStatus === 'Completed') {
        booking.refundEligible = false;
      }
      await booking.save();

      const historyEntry = await BookingHistory.create({
        bookingId: booking._id,
        oldStatus,
        newStatus,
        changedBy: req.currentUser!._id,
        note: parsed.data.note || '',
        changedAt: new Date(),
      });

      const populated = await populateBooking(booking._id);
      const providerDoc = await Provider.findById(booking.providerId);

      const recipientUserId =
        req.currentUser!._id.toString() === booking.customerId.toString()
          ? providerDoc?.userId
          : booking.customerId;

      if (recipientUserId) {
        await createAndEmitNotification({
          recipientId: recipientUserId,
          type: 'BOOKING_STATUS_CHANGED',
          title: `Booking ${booking.trackingNumber} Updated`,
          message:
            refundedAmountPkr > 0
              ? `Booking cancelled. Rs. ${refundedAmountPkr.toLocaleString()} has been refunded to your Sahulat Wallet.`
              : `Status changed from "${oldStatus}" to "${newStatus}".`,
          relatedBookingId: booking._id,
        });
      }

      const socketRecipients = [booking.customerId];
      if (providerDoc?.userId) {
        socketRecipients.push(providerDoc.userId);
      }

      emitBookingEvent(socketRecipients, 'booking:updated', {
        booking: populated,
        historyEntry,
      });

      res.json({
        message: `Booking transitioned from "${oldStatus}" to "${newStatus}".`,
        booking: populated,
        historyEntry,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Customer submits a rating & review for a Completed booking.
 */
router.post(
  '/:id/review',
  requireAuth,
  requireRole('customer'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = reviewSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid review input.',
        });
        return;
      }

      const access = await resolveBookingAccess(req, String(req.params.id));
      if (access.status !== 200) {
        res.status(access.status).json({ message: access.message });
        return;
      }

      const booking = access.booking;
      if (booking.status !== 'Completed') {
        res.status(400).json({
          message: 'You can only review a Completed booking.',
        });
        return;
      }

      const existing = await Review.findOne({ bookingId: booking._id });
      if (existing) {
        res.status(409).json({ message: 'You have already reviewed this booking.' });
        return;
      }

      const review = await Review.create({
        bookingId: booking._id,
        customerId: req.currentUser!._id,
        providerId: booking.providerId,
        rating: parsed.data.rating,
        comment: parsed.data.comment,
        reviewedAt: new Date(),
      });

      const agg = await Review.aggregate<{ avgRating: number; count: number }>([
        { $match: { providerId: booking.providerId } },
        {
          $group: {
            _id: '$providerId',
            avgRating: { $avg: '$rating' },
            count: { $sum: 1 },
          },
        },
      ]);

      if (agg[0]) {
        await Provider.findByIdAndUpdate(booking.providerId, {
          $set: {
            ratingAvg: Math.round(agg[0].avgRating * 10) / 10,
            ratingCount: agg[0].count,
          },
        });
      }

      res.status(201).json({ message: 'Review submitted.', review });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
