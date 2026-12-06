import mongoose, { Document, Schema, Types } from 'mongoose';

export type ProviderVerificationStatus = 'Pending' | 'Verified' | 'Rejected';

export interface IProviderDocument {
  url: string;
  publicId: string;
  originalName: string;
  mimeType: string;
  uploadedAt: Date;
}

export interface IProvider extends Document {
  userId: Types.ObjectId;
  externalProviderId?: string;
  providerName: string;
  serviceId: Types.ObjectId;
  category: string;
  areasServed: string[];
  yearsExperience: number;
  description: string;
  contactPhone: string;
  contactEmail: string;
  verificationStatus: ProviderVerificationStatus;
  rejectionReason: string | null;
  reviewedBy: Types.ObjectId | null;
  reviewedAt: Date | null;
  documents: IProviderDocument[];
  ratingAvg: number;
  ratingCount: number;
  joinedDate: Date;
  createdAt: Date;
  updatedAt: Date;
}

const providerDocumentSchema = new Schema<IProviderDocument>(
  {
    url: { type: String, required: true, trim: true },
    publicId: { type: String, required: true, trim: true },
    originalName: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, trim: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const providerSchema = new Schema<IProvider>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    externalProviderId: {
      type: String,
      default: undefined,
      trim: true,
    },
    providerName: {
      type: String,
      required: true,
      trim: true,
    },
    serviceId: {
      type: Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
      index: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    areasServed: {
      type: [String],
      default: [],
      index: true,
    },
    yearsExperience: {
      type: Number,
      default: 0,
      min: 0,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    contactPhone: {
      type: String,
      required: true,
      trim: true,
    },
    contactEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    verificationStatus: {
      type: String,
      enum: ['Pending', 'Verified', 'Rejected'],
      default: 'Pending',
      index: true,
    },
    rejectionReason: {
      type: String,
      default: null,
      trim: true,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    documents: {
      type: [providerDocumentSchema],
      default: [],
    },
    ratingAvg: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    ratingCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    joinedDate: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

providerSchema.index({ externalProviderId: 1 }, { unique: true, sparse: true });
providerSchema.index({ verificationStatus: 1, category: 1 });

export const Provider = mongoose.model<IProvider>('Provider', providerSchema);
