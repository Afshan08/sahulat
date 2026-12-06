import mongoose, { Document, Schema, Types } from 'mongoose';
import { getNextSequence } from './Counter.js';

export type PaymentStatus = 'Succeeded' | 'Failed' | 'Refunded';

export interface IPayment extends Document {
  paymentReference: string;
  bookingId: Types.ObjectId;
  customerId: Types.ObjectId;
  method: string;
  amountPkr: number;
  idempotencyKey: string;
  status: PaymentStatus;
  isFlaggedFraud: boolean;
  paidAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    paymentReference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    method: {
      type: String,
      default: 'SahulatWallet',
      trim: true,
    },
    amountPkr: {
      type: Number,
      required: true,
      min: 0,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['Succeeded', 'Failed', 'Refunded'],
      default: 'Succeeded',
      index: true,
    },
    isFlaggedFraud: {
      type: Boolean,
      default: false,
    },
    paidAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.index({ customerId: 1, paidAt: -1 });
paymentSchema.index({ bookingId: 1, status: 1 });

export async function generatePaymentReference(
  year = new Date().getFullYear()
): Promise<string> {
  const seq = await getNextSequence(`payment-${year}`);
  return `PAY-${year}-${String(seq).padStart(4, '0')}`;
}

export const Payment = mongoose.model<IPayment>('Payment', paymentSchema);
