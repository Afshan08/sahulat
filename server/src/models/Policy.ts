import mongoose, { Document, Schema } from 'mongoose';

export type PolicyCategory = 'Policy' | 'FAQ' | 'Terms';

export interface IPolicy extends Document {
  slug: string;
  title: string;
  category: PolicyCategory;
  content: string;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const policySchema = new Schema<IPolicy>(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['Policy', 'FAQ', 'Terms'],
      default: 'FAQ',
      index: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
    isPublished: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

export const Policy = mongoose.model<IPolicy>('Policy', policySchema);
