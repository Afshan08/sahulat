import mongoose, { Document, Schema } from 'mongoose';

export type UserRole = 'customer' | 'provider' | 'admin';

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  walletBalancePkr: number;
  externalCustomerId?: string | null;
  phone?: string | null;
  area?: string | null;
  city?: string | null;
  gender?: string | null;
  preferredLanguage: string;
  signupDate: Date;
  firstLoggedInAt: Date | null;
  lastLoggedInAt: Date | null;
  lastLoginIp: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['customer', 'provider', 'admin'],
      default: 'customer',
      index: true,
    },
    walletBalancePkr: {
      type: Number,
      default: 10000,
      min: 0,
    },
    externalCustomerId: {
      type: String,
      default: undefined,
      trim: true,
    },
    phone: {
      type: String,
      default: null,
      trim: true,
    },
    area: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    city: {
      type: String,
      default: null,
      trim: true,
    },
    gender: {
      type: String,
      default: null,
      trim: true,
    },
    preferredLanguage: {
      type: String,
      default: 'English',
      trim: true,
    },
    signupDate: {
      type: Date,
      default: Date.now,
    },
    firstLoggedInAt: {
      type: Date,
      default: null,
    },
    lastLoggedInAt: {
      type: Date,
      default: null,
    },
    lastLoginIp: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index({ externalCustomerId: 1 }, { unique: true, sparse: true });

export const User = mongoose.model<IUser>('User', userSchema);
