import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Printer, Receipt } from 'lucide-react';
import QRCode from 'qrcode';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!receipt) {
      setQrDataUrl('');
      return;
    }

    const payload = JSON.stringify({
      platform: 'Sahulat',
      ref: receipt.paymentReference,
      booking: receipt.bookingId?.trackingNumber || '',
      amountPkr: receipt.amountPkr,
      method: receipt.method,
      status: receipt.status,
      paidAt: receipt.paidAt,
    });

    void QRCode.toDataURL(payload, {
      width: 180,
      margin: 1,
      color: { dark: '#18181b', light: '#ffffff' },
    }).then(setQrDataUrl);
  }, [receipt]);

  if (!receipt) return null;

  const serviceName = receipt.bookingId?.serviceId?.serviceName || 'Service';
  const providerName = receipt.bookingId?.providerId?.providerName || 'Provider';
  const bookingRef = receipt.bookingId?.trackingNumber || 'N/A';
  const paidAtStr = new Date(receipt.paidAt).toLocaleString();

  function handleSaveImage() {
    if (!receipt) return;
    const canvas = document.createElement('canvas');
    const width = 640;
    const height = 760;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = '#e4e4e7';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, width - 40, height - 40);

    ctx.fillStyle = '#18181b';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('Sahulat Payment Receipt', 48, 72);

    ctx.fillStyle = '#71717a';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText('Official Sahulat Wallet Transaction Receipt', 48, 98);

    ctx.fillStyle = '#f4f4f5';
    ctx.fillRect(48, 124, width - 96, 84);
    ctx.fillStyle = '#71717a';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('Amount Paid', 68, 152);
    ctx.fillStyle = '#18181b';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText(`Rs. ${receipt.amountPkr.toLocaleString()}`, 68, 188);

    ctx.fillStyle = '#059669';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(receipt.status.toUpperCase(), width - 160, 174);

    const rows: Array<[string, string]> = [
      ['Receipt Reference', receipt.paymentReference],
      ['Booking ID', bookingRef],
      ['Service', serviceName],
      ['Provider', providerName],
      ['Payment Method', receipt.method],
      ['Paid At', paidAtStr],
      ['Idempotency Key', receipt.idempotencyKey],
    ];

    let y = 250;
    for (const [label, value] of rows) {
      ctx.fillStyle = '#71717a';
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText(label, 48, y);

      ctx.fillStyle = '#18181b';
      ctx.font = '600 14px system-ui, sans-serif';
      const truncated = value.length > 36 ? `${value.slice(0, 33)}...` : value;
      ctx.fillText(truncated, 240, y);

      ctx.strokeStyle = '#f4f4f5';
      ctx.beginPath();
      ctx.moveTo(48, y + 14);
      ctx.lineTo(width - 48, y + 14);
      ctx.stroke();
      y += 40;
    }

    const triggerDownload = () => {
      const link = document.createElement('a');
      link.download = `sahulat-receipt-${receipt.paymentReference}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };

    if (qrDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, (width - 150) / 2, 540, 150, 150);
        ctx.fillStyle = '#71717a';
        ctx.font = '12px system-ui, sans-serif';
        ctx.fillText('Scan to verify receipt', width / 2 - 58, 712);
        triggerDownload();
      };
      img.src = qrDataUrl;
    } else {
      triggerDownload();
    }
  }

  function handleSavePdf() {
    if (!receipt) return;
    const printWin = window.open('', '_blank', 'width=720,height=840');
    if (!printWin) return;
    printWin.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Sahulat Receipt - ${receipt.paymentReference}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; padding: 32px; color: #18181b; }
            .card { max-width: 520px; margin: 0 auto; border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px; }
            .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
            .amount-box { background: #f4f4f5; padding: 16px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
            .amount { font-size: 24px; font-weight: 700; }
            .badge { background: #059669; color: #fff; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
            .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #f4f4f5; font-size: 13px; }
            .label { color: #71717a; }
            .qr { text-align: center; margin-top: 20px; }
            .qr img { width: 150px; height: 150px; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="header">
              <div>
                <h2 style="margin:0;">Sahulat Payment Receipt</h2>
                <p style="margin:4px 0 0;color:#71717a;font-size:13px;">Official Sahulat Wallet Transaction Receipt</p>
              </div>
            </div>
            <div class="amount-box">
              <div>
                <div class="label" style="font-size:12px;">Amount Paid</div>
                <div class="amount">Rs. ${receipt.amountPkr.toLocaleString()}</div>
              </div>
              <span class="badge">${receipt.status}</span>
            </div>
            <div class="row"><span class="label">Receipt Reference</span><strong>${receipt.paymentReference}</strong></div>
            <div class="row"><span class="label">Booking ID</span><strong>${bookingRef}</strong></div>
            <div class="row"><span class="label">Service</span><strong>${serviceName}</strong></div>
            <div class="row"><span class="label">Provider</span><strong>${providerName}</strong></div>
            <div class="row"><span class="label">Payment Method</span><strong>${receipt.method}</strong></div>
            <div class="row"><span class="label">Paid At</span><span>${paidAtStr}</span></div>
            <div class="row"><span class="label">Idempotency Key</span><span style="font-family:monospace;font-size:11px;">${receipt.idempotencyKey}</span></div>
            ${qrDataUrl ? `<div class="qr"><img src="${qrDataUrl}" alt="Receipt QR Code" /><div class="label" style="font-size:12px;margin-top:6px;">Scan to verify receipt</div></div>` : ''}
          </div>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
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
              <span className="font-mono font-medium">{bookingRef}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Service</span>
              <span className="font-medium">{serviceName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Provider</span>
              <span className="font-medium">{providerName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Payment Method</span>
              <span className="font-medium">{receipt.method}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Paid At</span>
              <span>{paidAtStr}</span>
            </div>
            <div className="flex justify-between gap-2 pt-1 border-t">
              <span className="text-muted-foreground">Idempotency Key</span>
              <span className="font-mono text-[11px] truncate max-w-[180px]">
                {receipt.idempotencyKey}
              </span>
            </div>
          </div>

          {qrDataUrl && (
            <div className="flex flex-col items-center justify-center rounded-lg border bg-white p-3">
              <img
                src={qrDataUrl}
                alt="Payment Receipt QR Code"
                className="h-36 w-36"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Scan QR to verify receipt {receipt.paymentReference}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSaveImage}
            >
              <Download className="h-4 w-4" />
              Save as Picture
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={handleSavePdf}
            >
              <Printer className="h-4 w-4" />
              Save as PDF
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
