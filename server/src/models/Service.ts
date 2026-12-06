import mongoose, { Document, Schema } from 'mongoose';

export interface IService extends Document {
  externalServiceId?: string;
  category: string;
  serviceName: string;
  description: string;
  minPricePkr: number;
  maxPricePkr: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const serviceSchema = new Schema<IService>(
  {
    externalServiceId: {
      type: String,
      default: undefined,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    serviceName: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    minPricePkr: {
      type: Number,
      required: true,
      min: 0,
    },
    maxPricePkr: {
      type: Number,
      required: true,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

serviceSchema.index({ category: 1, serviceName: 1 }, { unique: true });
serviceSchema.index({ externalServiceId: 1 }, { unique: true, sparse: true });

export const Service = mongoose.model<IService>('Service', serviceSchema);
