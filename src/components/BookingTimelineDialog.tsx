import { useEffect, useState } from 'react';
import { AlertCircle, Clock, Loader2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  getBookingDetailsApi,
  type BookingHistoryEntry,
  type BookingItem,
} from '@/lib/api';

export function BookingTimelineDialog({
  bookingId,
  open,
  onOpenChange,
}: {
  bookingId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [booking, setBooking] = useState<BookingItem | null>(null);
  const [history, setHistory] = useState<BookingHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !bookingId) return;
    setLoading(true);
    setError(null);
    getBookingDetailsApi(bookingId)
      .then((res) => {
        setBooking(res.booking);
        setHistory(res.history);
      })
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : 'Failed to load booking history.'
        );
      })
      .finally(() => setLoading(false));
  }, [open, bookingId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>
            Booking History {booking ? `— ${booking.trackingNumber}` : ''}
          </DialogTitle>
          <DialogDescription>
            Append-only audit trail stored in MongoDB bookingHistory
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading status timeline...
          </div>
        ) : error ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : (
          <div className="flex-1 space-y-4 overflow-y-auto pr-1">
            {booking && (
              <div className="rounded-lg border bg-zinc-50 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">
                    {booking.serviceId?.serviceName}
                  </span>
                  <Badge>{booking.status}</Badge>
                </div>
                <p className="text-muted-foreground">
                  Provider: {booking.providerId?.providerName} • Customer:{' '}
                  {booking.customerId?.name}
                </p>
                <p className="text-muted-foreground">
                  Area: {booking.area} • Address: {booking.address}
                </p>
                <p className="font-medium">
                  Price: Rs. {booking.quotedPricePkr.toLocaleString()} (
                  {booking.paymentStatus})
                </p>
              </div>
            )}

            <div className="space-y-3">
              {history.map((entry) => (
                <div
                  key={entry._id}
                  className="flex items-start gap-3 rounded-lg border p-3 text-sm"
                >
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.oldStatus ? (
                        <>
                          <Badge variant="outline">{entry.oldStatus}</Badge>
                          <span className="text-xs text-muted-foreground">→</span>
                        </>
                      ) : null}
                      <Badge variant="secondary">{entry.newStatus}</Badge>
                    </div>
                    {entry.note && (
                      <p className="text-xs text-muted-foreground">{entry.note}</p>
                    )}
                    <p className="text-[11px] text-muted-foreground">
                      By {entry.changedBy?.name || 'User'} (
                      {entry.changedBy?.role || 'system'}) •{' '}
                      {new Date(entry.changedAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
