import { CheckCircle2, Receipt } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { PaymentReceipt } from '@/lib/api';

export function PaymentReceiptDialog({
  receipt,
  open,
  onOpenChange,
  idempotentReplay,
}: {
  receipt: PaymentReceipt | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  idempotentReplay?: boolean;
}) {
  if (!receipt) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Receipt className="h-5 w-5 text-emerald-600" />
            Payment Receipt
          </DialogTitle>
          <DialogDescription>
            Official Sahulat Wallet transaction receipt
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          {idempotentReplay && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Idempotent replay: duplicate payment request returned this original
              receipt without charging twice.
            </div>
          )}

          <div className="flex items-center justify-between rounded-lg border bg-zinc-50 p-3">
            <div>
              <p className="text-xs text-muted-foreground">Amount Paid</p>
              <p className="text-xl font-bold">
                Rs. {receipt.amountPkr.toLocaleString()}
              </p>
            </div>
            <Badge className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
              <CheckCircle2 className="h-3 w-3" />
              {receipt.status}
            </Badge>
          </div>

          <div className="space-y-2 rounded-lg border p-3 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Receipt Reference</span>
              <span className="font-mono font-medium">
                {receipt.paymentReference}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Booking ID</span>
              <span className="font-mono font-medium">
                {receipt.bookingId?.trackingNumber}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Service</span>
              <span className="font-medium">
                {receipt.bookingId?.serviceId?.serviceName || 'Service'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Provider</span>
              <span className="font-medium">
                {receipt.bookingId?.providerId?.providerName || 'Provider'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Payment Method</span>
              <span className="font-medium">{receipt.method}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Paid At</span>
              <span>{new Date(receipt.paidAt).toLocaleString()}</span>
            </div>
            <div className="flex justify-between gap-2 pt-1 border-t">
              <span className="text-muted-foreground">Idempotency Key</span>
              <span className="font-mono text-[11px] truncate max-w-[180px]">
                {receipt.idempotencyKey}
              </span>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
