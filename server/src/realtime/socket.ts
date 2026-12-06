import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type { Types } from 'mongoose';
import { Notification, type NotificationType } from '../models/Notification.js';
import { User, type UserRole } from '../models/User.js';
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../utils/auth.js';

let io: SocketIOServer | null = null;

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) result[key] = val;
  }
  return result;
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const authToken =
        (socket.handshake.auth?.token as string | undefined) ||
        cookies[AUTH_COOKIE_NAME];

      if (!authToken) {
        next(new Error('Authentication required.'));
        return;
      }

      const payload = verifyAuthToken(authToken);
      const user = await User.findById(payload.userId).select('_id role name');
      if (!user) {
        next(new Error('User not found.'));
        return;
      }

      socket.data.userId = user._id.toString();
      socket.data.role = user.role as UserRole;
      next();
    } catch {
      next(new Error('Invalid or expired authentication token.'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string | undefined;
    const role = socket.data.role as UserRole | undefined;
    if (userId) {
      void socket.join(`user:${userId}`);
    }
    if (role) {
      void socket.join(`role:${role}`);
    }
  });

  return io;
}

export function getSocketServer(): SocketIOServer | null {
  return io;
}

/**
 * Persists a notification in MongoDB FIRST, then emits a Socket.IO event
 * so offline users still see it upon reconnecting.
 */
export async function createAndEmitNotification(params: {
  recipientId: Types.ObjectId | string;
  type: NotificationType;
  title: string;
  message: string;
  relatedBookingId?: Types.ObjectId | string | null;
}) {
  const notification = await Notification.create({
    recipientId: params.recipientId,
    type: params.type,
    title: params.title,
    message: params.message,
    relatedBookingId: params.relatedBookingId ?? null,
  });

  if (io) {
    const recipientRoom = `user:${params.recipientId.toString()}`;
    const unreadCount = await Notification.countDocuments({
      recipientId: params.recipientId,
      isRead: false,
    });
    io.to(recipientRoom).emit('notification:new', {
      notification,
      unreadCount,
    });
  }

  return notification;
}

/**
 * Emits booking lifecycle updates to specific users and admin observers.
 */
export function emitBookingEvent(
  recipientUserIds: Array<Types.ObjectId | string>,
  eventName: 'booking:created' | 'booking:updated',
  payload: unknown
): void {
  if (!io) return;
  const uniqueRooms = new Set<string>([
    ...recipientUserIds.map((id) => `user:${id.toString()}`),
    'role:admin',
  ]);
  for (const room of uniqueRooms) {
    io.to(room).emit(eventName, payload);
  }
}
