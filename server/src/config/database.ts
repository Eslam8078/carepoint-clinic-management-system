import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDatabase() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10_000,
    maxPoolSize: env.NODE_ENV === 'production' ? 20 : 10,
    minPoolSize: env.NODE_ENV === 'production' ? 2 : 0,
    autoIndex: env.NODE_ENV !== 'production',
  });
  console.info(`MongoDB connected (${mongoose.connection.name})`);
}
