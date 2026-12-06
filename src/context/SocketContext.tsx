import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from '@/context/AuthContext';
import {
  getNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  type NotificationItem,
} from '@/lib/api';

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  lastBookingEventAt: number;
}

const SocketContext = createContext<SocketContextValue | undefined>(undefined);

export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastBookingEventAt, setLastBookingEventAt] = useState(0);

  const refreshNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const data = await getNotificationsApi();
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // Ignore transient errors
    }
  }, [user]);

  useEffect(() => {
    void refreshNotifications();
  }, [refreshNotifications]);

  useEffect(() => {
    if (!user) {
      setSocket(null);
      setConnected(false);
      return;
    }

    const s = io({
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));

    s.on(
      'notification:new',
      (payload: { notification: NotificationItem; unreadCount: number }) => {
        setNotifications((prev) => {
          if (prev.some((n) => n._id === payload.notification._id)) {
            return prev;
          }
          return [payload.notification, ...prev].slice(0, 30);
        });
        setUnreadCount(payload.unreadCount);
      }
    );

    s.on('booking:created', () => {
      setLastBookingEventAt(Date.now());
    });

    s.on('booking:updated', () => {
      setLastBookingEventAt(Date.now());
    });

    setSocket(s);

    return () => {
      s.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [user]);

  const markRead = useCallback(async (id: string) => {
    const res = await markNotificationReadApi(id);
    setNotifications((prev) =>
      prev.map((n) => (n._id === id ? res.notification : n))
    );
    setUnreadCount(res.unreadCount);
  }, []);

  const markAllRead = useCallback(async () => {
    await markAllNotificationsReadApi();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  }, []);

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        notifications,
        unreadCount,
        refreshNotifications,
        markRead,
        markAllRead,
        lastBookingEventAt,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error('useSocket must be used inside SocketProvider');
  }
  return ctx;
}
