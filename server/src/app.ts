import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import mongoose from 'mongoose';
import { connectDatabase } from './config/db.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import bookingsRoutes from './routes/bookings.js';
import chatRoutes from './routes/chat.js';
import notificationsRoutes from './routes/notifications.js';
import paymentsRoutes from './routes/payments.js';
import providersRoutes from './routes/providers.js';
import rolesRoutes from './routes/roles.js';
import servicesRoutes from './routes/services.js';

export function createApp() {
  const app = express();

  // Trust reverse proxy headers so req.ip reflects the true client IP
  app.set('trust proxy', true);

  app.use(
    cors({
      origin: process.env.CLIENT_URL || true,
      credentials: true,
    })
  );
  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/services', servicesRoutes);
  app.use('/api/providers', providersRoutes);
  app.use('/api/bookings', bookingsRoutes);
  app.use('/api/payments', paymentsRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', rolesRoutes);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ message: 'Internal server error.' });
  });

  return app;
}

let dbConnectPromise: Promise<void> | null = null;

/**
 * Serverless-safe Express handler for single-repo Vercel deployments.
 */
export function createVercelHandler() {
  const app = createApp();
  return async (req: Request, res: Response) => {
    if (mongoose.connection.readyState !== 1) {
      const uri = process.env.MONGODB_URI?.trim();
      if (!uri) {
        res.status(500).json({ message: 'Missing MONGODB_URI environment variable.' });
        return;
      }
      if (!dbConnectPromise) {
        dbConnectPromise = connectDatabase(uri)
          .then(() => undefined)
          .catch((err) => {
            dbConnectPromise = null;
            throw err;
          });
      }
      await dbConnectPromise;
    }
    return app(req, res);
  };
}
