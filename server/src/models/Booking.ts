import mongoose, { Document, Schema, Types } from 'mongoose';
import { getNextSequence } from './Counter.js';

export const BOOKING_STATUSES = [
  'Requested',
  'Accepted',
  'On the way',
  'In Progress',
  'Completed',
  'Cancelled',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type BookingPaymentStatus = 'Unpaid' | 'Paid' | 'Refunded';

/**
 * Valid server-side booking status transitions.
 */
export const BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  Requested: ['Accepted', 'Cancelled'],
  Accepted: ['On the way', 'Cancelled'],
  'On the way': ['In Progress', 'Cancelled'],
  'In Progress': ['Completed', 'Cancelled'],
  Completed: [],
  Cancelled: [],
};

export interface IBooking extends Document {
  trackingNumber: string;
  externalBookingId?: string;
  customerId: Types.ObjectId;
  providerId: Types.ObjectId;
  serviceId: Types.ObjectId;
  area: string;
  address: string;
  bookedAt: Date;
  scheduledFor: Date;
  status: BookingStatus;
  legacyStatus: string | null;
  quotedPricePkr: number;
  channel: string;
  paymentStatus: BookingPaymentStatus;
  refundEligible: boolean;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<IBooking>(
  {
    trackingNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    externalBookingId: {
      type: String,
      default: undefined,
      trim: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    providerId: {
      type: Schema.Types.ObjectId,
      ref: 'Provider',
      required: true,
      index: true,
    },
    serviceId: {
      type: Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
      index: true,
    },
    area: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    address: {
      type: String,
      required: true,
      trim: true,
    },
    bookedAt: {
      type: Date,
      default: Date.now,
    },
    scheduledFor: {
      type: Date,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      default: 'Requested',
      index: true,
    },
    legacyStatus: {
      type: String,
      default: null,
      trim: true,
    },
    quotedPricePkr: {
      type: Number,
      required: true,
      min: 0,
    },
    channel: {
      type: String,
      default: 'web',
      trim: true,
    },
    paymentStatus: {
      type: String,
      enum: ['Unpaid', 'Paid', 'Refunded'],
      default: 'Unpaid',
      index: true,
    },
    refundEligible: {
      type: Boolean,
      default: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

bookingSchema.index({ externalBookingId: 1 }, { unique: true, sparse: true });
bookingSchema.index({ customerId: 1, createdAt: -1 });
bookingSchema.index({ providerId: 1, status: 1, scheduledFor: 1 });
bookingSchema.index({ status: 1, area: 1 });
bookingSchema.index({ serviceId: 1, status: 1 });

export async function generateBookingTrackingNumber(
  year = new Date().getFullYear()
): Promise<string> {
  const seq = await getNextSequence(`booking-${year}`);
  return `SH-${year}-${String(seq).padStart(4, '0')}`;
}

export const Booking = mongoose.model<IBooking>('Booking', bookingSchema);
