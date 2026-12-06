import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Calendar,
  CreditCard,
  History,
  Loader2,
  MapPin,
  Receipt,
  Search,
  Star,
  Wallet,
} from 'lucide-react';
import { BookingTimelineDialog } from '@/components/BookingTimelineDialog';
import { PaymentReceiptDialog } from '@/components/PaymentReceiptDialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/AuthContext';
import { useSocket } from '@/context/SocketContext';
import {
  createBookingApi,
  getBookingsApi,
  getProviderAvailabilityApi,
  getServicesApi,
  getVerifiedProvidersApi,
  getWalletApi,
  payForBookingApi,
  submitBookingReviewApi,
  updateBookingStatusApi,
  type AvailabilitySlot,
  type BookingItem,
  type PaymentReceipt,
  type ProviderProfile,
  type ServiceItem,
} from '@/lib/api';

type CustomerTab = 'browse' | 'bookings' | 'wallet';

function makeIdempotencyKey(bookingId: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `pay-${bookingId}-${rand}`;
}

export function CustomerWorkspace({
  onDataChanged,
}: {
  onDataChanged?: () => void;
}) {
  const { user, refreshUser } = useAuth();
  const { lastBookingEventAt } = useSocket();

  const [tab, setTab] = useState<CustomerTab>('browse');
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [walletBalance, setWalletBalance] = useState<number>(
    user?.walletBalancePkr ?? 10000
  );
  const [payments, setPayments] = useState<PaymentReceipt[]>([]);

  const [selectedCategory, setSelectedCategory] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [searchText, setSearchText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Booking modal state
  const [bookingProvider, setBookingProvider] = useState<ProviderProfile | null>(
    null
  );
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [bookingArea, setBookingArea] = useState(user?.area || '');
  const [bookingAddress, setBookingAddress] = useState('');
  const [scheduledFor, setScheduledFor] = useState(() =>
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16)
  );
  const [quotedPricePkr, setQuotedPricePkr] = useState('');
  const [bookingNotes, setBookingNotes] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);

  // Timeline, Receipt, Review modals
  const [timelineBookingId, setTimelineBookingId] = useState<string | null>(
    null
  );
  const [activeReceipt, setActiveReceipt] = useState<PaymentReceipt | null>(
    null
  );
  const [receiptReplay, setReceiptReplay] = useState(false);
  const [payingBookingId, setPayingBookingId] = useState<string | null>(null);
  const [reviewBookingId, setReviewBookingId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [svcRes, provRes, bookRes, walletRes] = await Promise.all([
        getServicesApi(),
        getVerifiedProvidersApi({
          category: selectedCategory || undefined,
          area: areaFilter.trim() || undefined,
          search: searchText.trim() || undefined,
        }),
        getBookingsApi(),
        getWalletApi(),
      ]);
      setServices(svcRes.services);
      setProviders(provRes.providers);
      setBookings(bookRes.bookings);
      setWalletBalance(walletRes.walletBalancePkr);
      setPayments(walletRes.payments);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load marketplace data.'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, areaFilter, searchText]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Real-time refresh when Socket.IO receives booking:created or booking:updated
  useEffect(() => {
    if (lastBookingEventAt > 0) {
      void loadAll();
      onDataChanged?.();
    }
  }, [lastBookingEventAt, loadAll, onDataChanged]);

  const categories = useMemo(
    () => Array.from(new Set(services.map((s) => s.category))),
    [services]
  );

  async function openBookingModal(provider: ProviderProfile) {
    setBookingProvider(provider);
    setSelectedSlotId('');
    const svc =
      typeof provider.serviceId === 'object' ? provider.serviceId : null;
    setQuotedPricePkr(svc ? String(svc.minPricePkr) : '1500');
    setBookingArea(provider.areasServed[0] || user?.area || '');
    try {
      const res = await getProviderAvailabilityApi(provider._id);
      setSlots(res.slots);
    } catch {
      setSlots([]);
    }
  }

  async function handleCreateBooking(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!bookingProvider) return;
    setError(null);
    setStatusMessage(null);
    setSubmittingBooking(true);

    const svc =
      typeof bookingProvider.serviceId === 'object'
        ? bookingProvider.serviceId
        : null;

    try {
      const res = await createBookingApi({
        providerId: bookingProvider._id,
        serviceId: svc?._id,
        scheduledFor,
        area: bookingArea,
        address: bookingAddress,
        quotedPricePkr: Number(quotedPricePkr),
        notes: bookingNotes,
        slotId: selectedSlotId || undefined,
      });
      setStatusMessage(res.message);
      setBookingProvider(null);
      setBookingAddress('');
      setBookingNotes('');
      setTab('bookings');
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create booking.'
      );
    } finally {
      setSubmittingBooking(false);
    }
  }

  async function handlePay(booking: BookingItem) {
    setError(null);
    setStatusMessage(null);
    setPayingBookingId(booking._id);
    const idempotencyKey = makeIdempotencyKey(booking._id);

    try {
      const res = await payForBookingApi({
        bookingId: booking._id,
        idempotencyKey,
      });
      setWalletBalance(res.walletBalancePkr);
      setActiveReceipt(res.payment);
      setReceiptReplay(res.idempotentReplay);
      setStatusMessage(res.message);
      await Promise.all([loadAll(), refreshUser()]);
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setPayingBookingId(null);
    }
  }

  async function handleCancelBooking(bookingId: string) {
    setError(null);
    try {
      const res = await updateBookingStatusApi(bookingId, {
        status: 'Cancelled',
        note: 'Cancelled by customer',
      });
      setStatusMessage(res.message);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to cancel booking.'
      );
    }
  }

  async function handleSubmitReview(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reviewBookingId) return;
    setError(null);
    try {
      await submitBookingReviewApi(reviewBookingId, {
        rating: reviewRating,
        comment: reviewComment,
      });
      setReviewBookingId(null);
      setReviewComment('');
      setStatusMessage('Thank you! Your review has been saved.');
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to submit review.'
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={tab === 'browse' ? 'default' : 'outline'}
            onClick={() => setTab('browse')}
          >
            Browse &amp; Book
          </Button>
          <Button
            size="sm"
            variant={tab === 'bookings' ? 'default' : 'outline'}
            onClick={() => setTab('bookings')}
          >
            My Bookings ({bookings.length})
          </Button>
          <Button
            size="sm"
            variant={tab === 'wallet' ? 'default' : 'outline'}
            onClick={() => setTab('wallet')}
          >
            <Wallet className="h-4 w-4" />
            Wallet (Rs. {walletBalance.toLocaleString()})
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {statusMessage && (
        <Alert>
          <AlertDescription>{statusMessage}</AlertDescription>
        </Alert>
      )}

      {tab === 'browse' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Browse Services &amp; Verified Providers
            </CardTitle>
            <CardDescription>
              Book verified professionals with transparent PKR pricing
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={selectedCategory === '' ? 'default' : 'outline'}
                onClick={() => setSelectedCategory('')}
              >
                All Categories
              </Button>
              {categories.map((cat) => (
                <Button
                  key={cat}
                  size="sm"
                  variant={selectedCategory === cat ? 'default' : 'outline'}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {cat}
                </Button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search provider or service..."
                  className="pl-9"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
              </div>
              <div className="relative">
                <MapPin className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Filter by area (e.g. Clifton, DHA)..."
                  className="pl-9"
                  value={areaFilter}
                  onChange={(e) => setAreaFilter(e.target.value)}
                />
              </div>
            </div>

            {loading ? (
              <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading verified providers...
              </div>
            ) : providers.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">
                No verified providers match your current filters.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {providers.map((provider) => {
                  const svc =
                    typeof provider.serviceId === 'object'
                      ? provider.serviceId
                      : null;

                  return (
                    <Card key={provider._id} className="border-zinc-200">
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <CardTitle className="flex items-center gap-1.5 text-base">
                              {provider.providerName}
                              <Badge className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
                                <BadgeCheck className="h-3 w-3" />
                                Verified
                              </Badge>
                            </CardTitle>
                            <CardDescription>
                              {svc
                                ? `${svc.serviceName} (${svc.category})`
                                : provider.category}
                            </CardDescription>
                          </div>

                          <Badge variant="outline" className="gap-1">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                            {provider.ratingAvg > 0
                              ? provider.ratingAvg.toFixed(1)
                              : 'New'}
                          </Badge>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-3 text-sm">
                        <p className="text-muted-foreground">
                          {provider.description}
                        </p>

                        <div className="flex flex-wrap gap-1.5">
                          {provider.areasServed.map((area) => (
                            <Badge key={area} variant="secondary">
                              {area}
                            </Badge>
                          ))}
                        </div>

                        <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
                          <span>{provider.yearsExperience} yrs experience</span>
                          {svc && (
                            <span className="font-medium text-foreground">
                              Rs. {svc.minPricePkr.toLocaleString()} –{' '}
                              {svc.maxPricePkr.toLocaleString()}
                            </span>
                          )}
                        </div>

                        <Button
                          size="sm"
                          className="w-full"
                          onClick={() => void openBookingModal(provider)}
                        >
                          <Calendar className="h-4 w-4" />
                          Book Service
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'bookings' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">My Bookings</CardTitle>
            <CardDescription>
              Updates live via Socket.IO as providers accept and progress jobs
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {bookings.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">
                You have not created any bookings yet.
              </p>
            ) : (
              bookings.map((b) => (
                <div
                  key={b._id}
                  className="rounded-lg border bg-white p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold">
                          {b.trackingNumber}
                        </span>
                        <Badge>{b.status}</Badge>
                        <Badge
                          variant={
                            b.paymentStatus === 'Paid' ? 'default' : 'outline'
                          }
                        >
                          {b.paymentStatus}
                        </Badge>
                      </div>
                      <p className="text-sm font-medium mt-1">
                        {b.serviceId?.serviceName} — {b.providerId?.providerName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {b.area} • {b.address} • Scheduled:{' '}
                        {new Date(b.scheduledFor).toLocaleString()}
                      </p>
                    </div>
                    <p className="text-base font-semibold">
                      Rs. {b.quotedPricePkr.toLocaleString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setTimelineBookingId(b._id)}
                    >
                      <History className="h-3.5 w-3.5" />
                      History
                    </Button>

                    {b.paymentStatus === 'Unpaid' &&
                      b.status !== 'Cancelled' && (
                        <Button
                          size="sm"
                          disabled={payingBookingId === b._id}
                          onClick={() => void handlePay(b)}
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          {payingBookingId === b._id
                            ? 'Paying...'
                            : 'Pay with Wallet'}
                        </Button>
                      )}

                    {(b.status === 'Requested' || b.status === 'Accepted') && (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => void handleCancelBooking(b._id)}
                      >
                        Cancel
                      </Button>
                    )}

                    {b.status === 'Completed' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setReviewBookingId(b._id)}
                      >
                        <Star className="h-3.5 w-3.5" />
                        Leave Review
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'wallet' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Sahulat Wallet — Rs. {walletBalance.toLocaleString()}
            </CardTitle>
            <CardDescription>
              Simulated wallet transactions with idempotent payment protection
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {payments.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">
                No wallet transactions yet.
              </p>
            ) : (
              payments.map((p) => (
                <div
                  key={p._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                >
                  <div>
                    <p className="font-mono font-medium">
                      {p.paymentReference} — {p.bookingId?.trackingNumber}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {p.bookingId?.serviceId?.serviceName} •{' '}
                      {new Date(p.paidAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold">
                      - Rs. {p.amountPkr.toLocaleString()}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setActiveReceipt(p);
                        setReceiptReplay(false);
                      }}
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      Receipt
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Create Booking Dialog */}
      <Dialog
        open={Boolean(bookingProvider)}
        onOpenChange={(open) => !open && setBookingProvider(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Book {bookingProvider?.providerName}
            </DialogTitle>
            <DialogDescription>
              {typeof bookingProvider?.serviceId === 'object'
                ? `${bookingProvider.serviceId.category} — ${bookingProvider.serviceId.serviceName}`
                : bookingProvider?.category}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateBooking} className="space-y-4">
            {slots.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="book-slot">Available Provider Slots</Label>
                <select
                  id="book-slot"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                  value={selectedSlotId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedSlotId(id);
                    const slot = slots.find((s) => s._id === id);
                    if (slot) {
                      setScheduledFor(`${slot.date}T10:00`);
                    }
                  }}
                >
                  <option value="">Custom date/time</option>
                  {slots.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.date} ({s.slot})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="book-area">Area</Label>
                <Input
                  id="book-area"
                  required
                  value={bookingArea}
                  onChange={(e) => setBookingArea(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="book-price">Quoted Price (PKR)</Label>
                <Input
                  id="book-price"
                  type="number"
                  required
                  value={quotedPricePkr}
                  onChange={(e) => setQuotedPricePkr(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="book-address">Street Address</Label>
              <Input
                id="book-address"
                placeholder="House 14, Block 7, Gulshan-e-Iqbal"
                required
                value={bookingAddress}
                onChange={(e) => setBookingAddress(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="book-date">Scheduled Date &amp; Time</Label>
              <Input
                id="book-date"
                type="datetime-local"
                required
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="book-notes">Notes (optional)</Label>
              <Input
                id="book-notes"
                placeholder="Any special instructions..."
                value={bookingNotes}
                onChange={(e) => setBookingNotes(e.target.value)}
              />
            </div>

            <Button type="submit" className="w-full" disabled={submittingBooking}>
              {submittingBooking ? 'Creating Booking...' : 'Confirm Booking'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Review Dialog */}
      <Dialog
        open={Boolean(reviewBookingId)}
        onOpenChange={(open) => !open && setReviewBookingId(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rate Your Experience</DialogTitle>
            <DialogDescription>
              Submit a rating from 1 to 5 stars
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitReview} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="rev-rating">Rating (1–5)</Label>
              <Input
                id="rev-rating"
                type="number"
                min={1}
                max={5}
                required
                value={reviewRating}
                onChange={(e) => setReviewRating(Number(e.target.value))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rev-comment">Comment</Label>
              <Input
                id="rev-comment"
                placeholder="Prompt and professional service..."
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full">
              Submit Review
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <BookingTimelineDialog
        bookingId={timelineBookingId}
        open={Boolean(timelineBookingId)}
        onOpenChange={(open) => !open && setTimelineBookingId(null)}
      />

      <PaymentReceiptDialog
        receipt={activeReceipt}
        open={Boolean(activeReceipt)}
        onOpenChange={(open) => !open && setActiveReceipt(null)}
        idempotentReplay={receiptReplay}
      />
    </div>
  );
}
