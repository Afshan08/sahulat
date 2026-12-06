import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IProviderGig extends Document {
  providerId: Types.ObjectId;
  userId: Types.ObjectId;
  serviceId: Types.ObjectId;
  title: string;
  category: string;
  description: string;
  pricePkr: number;
  areasServed: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const providerGigSchema = new Schema<IProviderGig>(
  {
    providerId: {
      type: Schema.Types.ObjectId,
      ref: 'Provider',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    serviceId: {
      type: Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 120,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 1000,
    },
    pricePkr: {
      type: Number,
      required: true,
      min: 0,
    },
    areasServed: {
      type: [String],
      default: [],
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    collection: 'providerGigs',
    timestamps: true,
  }
);

providerGigSchema.index({ providerId: 1, createdAt: -1 });

export const ProviderGig = mongoose.model<IProviderGig>(
  'ProviderGig',
  providerGigSchema
);
