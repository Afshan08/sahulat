import { useState } from 'react';
import { Bell, CheckCheck, Wifi, WifiOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useSocket } from '@/context/SocketContext';

export function NotificationBell() {
  const { connected, notifications, unreadCount, markRead, markAllRead } =
    useSocket();
  const [open, setOpen] = useState(false);

  return (
    <div className="flex items-center gap-2">
      <Badge
        variant="outline"
        className="gap-1.5 text-xs font-normal"
        title={connected ? 'Socket.IO connected' : 'Socket.IO disconnected'}
      >
        {connected ? (
          <Wifi className="h-3 w-3 text-emerald-600" />
        ) : (
          <WifiOff className="h-3 w-3 text-muted-foreground" />
        )}
        {connected ? 'Live' : 'Offline'}
      </Badge>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm" className="relative">
            <Bell className="h-4 w-4" />
            Alerts
            {unreadCount > 0 && (
              <Badge className="ml-1 h-5 min-w-5 justify-center rounded-full px-1.5 text-[10px]">
                {unreadCount}
              </Badge>
            )}
          </Button>
        </DialogTrigger>

        <DialogContent className="max-h-[80vh] flex flex-col">
          <DialogHeader className="pr-8">
            <div className="flex items-center justify-between gap-2">
              <div>
                <DialogTitle>Notifications</DialogTitle>
                <DialogDescription>
                  Real-time alerts persisted in MongoDB
                </DialogDescription>
              </div>
              {unreadCount > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void markAllRead()}
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </Button>
              )}
            </div>
          </DialogHeader>

          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            {notifications.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No notifications yet.
              </p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n._id}
                  className={`rounded-lg border p-3 text-sm ${
                    n.isRead ? 'bg-background' : 'border-zinc-900/20 bg-zinc-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{n.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {n.message}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        {new Date(n.createdAt).toLocaleString()}
                      </p>
                    </div>
                    {!n.isRead && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => void markRead(n._id)}
                      >
                        Read
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
