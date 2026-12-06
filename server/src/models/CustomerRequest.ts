import mongoose, { Document, Schema, Types } from 'mongoose';
import { getNextSequence } from './Counter.js';

export type CustomerRequestStatus = 'Open' | 'In Review' | 'Resolved';

export interface ICustomerRequest extends Document {
  ticketId: string;
  customerName: string;
  email: string;
  bookingTrackingId: string | null;
  bookingId: Types.ObjectId | null;
  userId: Types.ObjectId | null;
  subject: string;
  message: string;
  status: CustomerRequestStatus;
  submittedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const customerRequestSchema = new Schema<ICustomerRequest>(
  {
    ticketId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    bookingTrackingId: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000,
    },
    status: {
      type: String,
      enum: ['Open', 'In Review', 'Resolved'],
      default: 'Open',
      index: true,
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: 'customerRequests',
    timestamps: true,
  }
);

export async function generateSupportTicketId(): Promise<string> {
  const seq = await getNextSequence('supportTicket');
  return `SUP-${1000 + seq}`;
}

export const CustomerRequest = mongoose.model<ICustomerRequest>(
  'CustomerRequest',
  customerRequestSchema
);
