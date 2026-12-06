import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IAvailability extends Document {
  providerId: Types.ObjectId;
  date: string;
  slot: string;
  isBooked: boolean;
  bookingId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const availabilitySchema = new Schema<IAvailability>(
  {
    providerId: {
      type: Schema.Types.ObjectId,
      ref: 'Provider',
      required: true,
      index: true,
    },
    date: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    slot: {
      type: String,
      required: true,
      trim: true,
    },
    isBooked: {
      type: Boolean,
      default: false,
    },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
  },
  {
    collection: 'availability',
    timestamps: true,
  }
);

availabilitySchema.index({ providerId: 1, date: 1, slot: 1 }, { unique: true });

export const Availability = mongoose.model<IAvailability>(
  'Availability',
  availabilitySchema
);
