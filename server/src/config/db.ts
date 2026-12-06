import mongoose from 'mongoose';

/**
 * Connects Mongoose to MongoDB Atlas, targeting the `sahulat` database by default
 * unless a database name is explicitly provided via MONGODB_DB_NAME.
 */
export async function connectDatabase(uri: string): Promise<typeof mongoose> {
  const dbName = process.env.MONGODB_DB_NAME?.trim() || 'sahulat';
  return mongoose.connect(uri, { dbName });
}
