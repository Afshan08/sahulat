import mongoose, { Document, Schema, Types } from 'mongoose';

export type NotificationType =
  | 'BOOKING_CREATED'
  | 'BOOKING_STATUS_CHANGED'
  | 'PROVIDER_VERIFIED'
  | 'PROVIDER_REJECTED'
  | 'PAYMENT_SUCCEEDED'
  | 'SYSTEM';

export interface INotification extends Document {
  recipientId: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  relatedBookingId: Types.ObjectId | null;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        'BOOKING_CREATED',
        'BOOKING_STATUS_CHANGED',
        'PROVIDER_VERIFIED',
        'PROVIDER_REJECTED',
        'PAYMENT_SUCCEEDED',
        'SYSTEM',
      ],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    relatedBookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1 });

export const Notification = mongoose.model<INotification>(
  'Notification',
  notificationSchema
);
