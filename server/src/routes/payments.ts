import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import {
  Booking,
  Payment,
  Provider,
  User,
  generatePaymentReference,
} from '../models/index.js';
import {
  createAndEmitNotification,
  emitBookingEvent,
} from '../realtime/socket.js';

const router = Router();

const createPaymentSchema = z.object({
  bookingId: z.string().trim().min(1, 'Booking ID is required.'),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'Idempotency key must be at least 8 characters.')
    .max(128)
    .optional(),
});

async function buildReceipt(paymentId: mongoose.Types.ObjectId | string) {
  return Payment.findById(paymentId)
    .populate({
      path: 'bookingId',
      select:
        'trackingNumber area address scheduledFor status quotedPricePkr paymentStatus bookedAt serviceId providerId',
      populate: [
        { path: 'serviceId', select: 'category serviceName' },
        { path: 'providerId', select: 'providerName contactPhone' },
      ],
    })
    .populate('customerId', 'name email area city');
}

/**
 * Customer: retrieve Sahulat Wallet balance and payment transaction history.
 */
router.get(
  '/wallet',
  requireAuth,
  requireRole('customer'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const payments = await Payment.find({
        customerId: req.currentUser!._id,
      })
        .populate({
          path: 'bookingId',
          select: 'trackingNumber status area scheduledFor serviceId',
          populate: { path: 'serviceId', select: 'category serviceName' },
        })
        .sort({ paidAt: -1 });

      res.json({
        walletBalancePkr: req.currentUser!.walletBalancePkr,
        payments,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Customer: pay for a booking using Sahulat Wallet with database-level idempotency.
 */
router.post(
  '/',
  requireAuth,
  requireRole('customer'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message || 'Invalid payment payload.',
        });
        return;
      }

      const headerKey =
        typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key'].trim()
          : undefined;
      const idempotencyKey = parsed.data.idempotencyKey || headerKey;

      if (!idempotencyKey || idempotencyKey.length < 8) {
        res.status(400).json({
          message:
            'An idempotencyKey (body or Idempotency-Key header, min 8 chars) is required.',
        });
        return;
      }

      const { bookingId } = parsed.data;
      if (!mongoose.isValidObjectId(bookingId)) {
        res.status(400).json({ message: 'Invalid booking ID.' });
        return;
      }

      const customerId = req.currentUser!._id;

      const existingByKey = await Payment.findOne({ idempotencyKey });
      if (existingByKey) {
        if (
          existingByKey.customerId.toString() !== customerId.toString() ||
          existingByKey.bookingId.toString() !== bookingId
        ) {
          res.status(409).json({
            message:
              'Idempotency key already used for a different customer or booking.',
          });
          return;
        }

        const receipt = await buildReceipt(existingByKey._id);
        res.status(200).json({
          idempotentReplay: true,
          message:
            'Duplicate payment request detected — returning original receipt without double-charging.',
          payment: receipt,
          walletBalancePkr: req.currentUser!.walletBalancePkr,
        });
        return;
      }

      const booking = await Booking.findById(bookingId);
      if (!booking) {
        res.status(404).json({ message: 'Booking not found.' });
        return;
      }

      if (booking.customerId.toString() !== customerId.toString()) {
        res.status(403).json({
          message: 'Forbidden: you can only pay for your own bookings.',
        });
        return;
      }

      if (booking.status === 'Cancelled') {
        res.status(400).json({
          message: 'Cannot pay for a cancelled booking.',
        });
        return;
      }

      if (booking.paymentStatus === 'Paid') {
        res.status(409).json({
          message: 'This booking has already been paid.',
        });
        return;
      }

      const amountPkr = booking.quotedPricePkr;

      const updatedCustomer = await User.findOneAndUpdate(
        { _id: customerId, walletBalancePkr: { $gte: amountPkr } },
        { $inc: { walletBalancePkr: -amountPkr } },
        { new: true }
      );

      if (!updatedCustomer) {
        res.status(400).json({
          message: `Insufficient Sahulat Wallet balance. Required: Rs. ${amountPkr.toLocaleString()}, Available: Rs. ${req.currentUser!.walletBalancePkr.toLocaleString()}.`,
        });
        return;
      }

      let payment;
      try {
        const paymentReference = await generatePaymentReference();
        payment = await Payment.create({
          paymentReference,
          bookingId: booking._id,
          customerId,
          method: 'SahulatWallet',
          amountPkr,
          idempotencyKey,
          status: 'Succeeded',
          paidAt: new Date(),
        });
      } catch (err: unknown) {
        const mongoErr = err as { code?: number };
        await User.findByIdAndUpdate(customerId, {
          $inc: { walletBalancePkr: amountPkr },
        });

        if (mongoErr?.code === 11000) {
          const replay = await Payment.findOne({ idempotencyKey });
          if (replay) {
            const receipt = await buildReceipt(replay._id);
            const latestUser = await User.findById(customerId);
            res.status(200).json({
              idempotentReplay: true,
              message:
                'Duplicate payment request detected — returning original receipt without double-charging.',
              payment: receipt,
              walletBalancePkr: latestUser?.walletBalancePkr ?? 0,
            });
            return;
          }
        }
        throw err;
      }

      booking.paymentStatus = 'Paid';
      booking.refundEligible = booking.status !== 'Completed';
      await booking.save();

      const receipt = await buildReceipt(payment._id);
      const provider = await Provider.findById(booking.providerId);

      await createAndEmitNotification({
        recipientId: customerId,
        type: 'PAYMENT_SUCCEEDED',
        title: `Payment Receipt ${payment.paymentReference}`,
        message: `Paid Rs. ${amountPkr.toLocaleString()} for booking ${booking.trackingNumber}.`,
        relatedBookingId: booking._id,
      });

      if (provider?.userId) {
        await createAndEmitNotification({
          recipientId: provider.userId,
          type: 'PAYMENT_SUCCEEDED',
          title: `Booking ${booking.trackingNumber} Paid`,
          message: `Customer completed payment of Rs. ${amountPkr.toLocaleString()}.`,
          relatedBookingId: booking._id,
        });
      }

      const recipients = [customerId];
      if (provider?.userId) recipients.push(provider.userId);
      emitBookingEvent(recipients, 'booking:updated', {
        bookingId: booking._id,
        paymentStatus: 'Paid',
      });

      res.status(201).json({
        idempotentReplay: false,
        message: `Payment of Rs. ${amountPkr.toLocaleString()} succeeded.`,
        payment: receipt,
        walletBalancePkr: updatedCustomer.walletBalancePkr,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Retrieve a specific payment receipt (accessible to booking customer, provider, or admin).
 */
router.get(
  '/:id/receipt',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const query = mongoose.isValidObjectId(id)
        ? { _id: id }
        : { paymentReference: id.toUpperCase() };

      const payment = await Payment.findOne(query);
      if (!payment) {
        res.status(404).json({ message: 'Payment receipt not found.' });
        return;
      }

      const userId = req.currentUser!._id.toString();
      if (req.userRole === 'customer' && payment.customerId.toString() !== userId) {
        res.status(403).json({ message: 'Forbidden: access denied.' });
        return;
      }

      if (req.userRole === 'provider') {
        const [provider, booking] = await Promise.all([
          Provider.findOne({ userId }),
          Booking.findById(payment.bookingId),
        ]);
        if (
          !provider ||
          !booking ||
          booking.providerId.toString() !== provider._id.toString()
        ) {
          res.status(403).json({ message: 'Forbidden: access denied.' });
          return;
        }
      }

      const receipt = await buildReceipt(payment._id);
      res.json({ receipt });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
