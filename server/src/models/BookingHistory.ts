import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IBookingHistory extends Document {
  bookingId: Types.ObjectId;
  oldStatus: string | null;
  newStatus: string;
  changedBy: Types.ObjectId;
  note: string;
  changedAt: Date;
}

const bookingHistorySchema = new Schema<IBookingHistory>(
  {
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true,
    },
    oldStatus: {
      type: String,
      default: null,
    },
    newStatus: {
      type: String,
      required: true,
    },
    changedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    note: {
      type: String,
      default: '',
      trim: true,
    },
    changedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    collection: 'bookingHistory',
  }
);

bookingHistorySchema.index({ bookingId: 1, changedAt: 1 });

function rejectMutation(): never {
  throw new Error('BookingHistory is append-only and cannot be modified or deleted.');
}

bookingHistorySchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'],
  rejectMutation
);

export const BookingHistory = mongoose.model<IBookingHistory>(
  'BookingHistory',
  bookingHistorySchema
);
