import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Loader2,
  MapPin,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { BookingTimelineDialog } from '@/components/BookingTimelineDialog';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/AuthContext';
import { useSocket } from '@/context/SocketContext';
import {
  addMyAvailabilityApi,
  createMyGigApi,
  deleteMyGigApi,
  getBookingsApi,
  getMyAvailabilityApi,
  getMyGigsApi,
  getMyProviderProfileApi,
  getServicesApi,
  submitProviderApplicationApi,
  updateBookingStatusApi,
  type AvailabilitySlot,
  type BookingItem,
  type BookingStatus,
  type ProviderGigItem,
  type ProviderProfile,
  type ServiceItem,
} from '@/lib/api';

type ProviderTab = 'jobs' | 'gigs' | 'availability' | 'profile';

const PROVIDER_NEXT_ACTIONS: Partial<
  Record<BookingStatus, Array<{ status: BookingStatus; label: string; variant?: 'default' | 'outline' | 'destructive' }>>
> = {
  Requested: [
    { status: 'Accepted', label: 'Accept Job', variant: 'default' },
    { status: 'Cancelled', label: 'Decline', variant: 'destructive' },
  ],
  Accepted: [
    { status: 'On the way', label: 'On the Way', variant: 'default' },
    { status: 'Cancelled', label: 'Cancel', variant: 'destructive' },
  ],
  'On the way': [
    { status: 'In Progress', label: 'Start Work', variant: 'default' },
    { status: 'Cancelled', label: 'Cancel', variant: 'destructive' },
  ],
  'In Progress': [
    { status: 'Completed', label: 'Mark Completed', variant: 'default' },
  ],
};

export function ProviderWorkspace({
  activeTab,
  onTabChange,
  onApplicationUpdated,
}: {
  activeTab?: ProviderTab;
  onTabChange?: (tab: ProviderTab) => void;
  onApplicationUpdated?: () => void;
}) {
  const { user } = useAuth();
  const { lastBookingEventAt } = useSocket();

  const [internalTab, setInternalTab] = useState<ProviderTab>('jobs');
  const tab = activeTab ?? internalTab;
  const setTab = onTabChange ?? setInternalTab;
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [gigs, setGigs] = useState<ProviderGigItem[]>([]);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [updatingBookingId, setUpdatingBookingId] = useState<string | null>(null);
  const [timelineBookingId, setTimelineBookingId] = useState<string | null>(null);

  // Availability form
  const [slotDate, setSlotDate] = useState(() =>
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [slotTime, setSlotTime] = useState('10:00-12:00');
  const [addingSlot, setAddingSlot] = useState(false);

  // Create gig form
  const [gigTitle, setGigTitle] = useState('');
  const [gigServiceId, setGigServiceId] = useState('');
  const [gigPricePkr, setGigPricePkr] = useState('2500');
  const [gigAreas, setGigAreas] = useState('');
  const [gigDescription, setGigDescription] = useState('');
  const [creatingGig, setCreatingGig] = useState(false);

  const [providerName, setProviderName] = useState(user?.name || '');
  const [serviceId, setServiceId] = useState('');
  const [areasServed, setAreasServed] = useState('');
  const [yearsExperience, setYearsExperience] = useState('2');
  const [contactPhone, setContactPhone] = useState(user?.phone || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [description, setDescription] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [svcRes, profRes, bookRes, availRes, gigsRes] = await Promise.all([
        getServicesApi(),
        getMyProviderProfileApi(),
        getBookingsApi(),
        getMyAvailabilityApi().catch(() => ({ slots: [] as AvailabilitySlot[] })),
        getMyGigsApi().catch(() => ({ gigs: [] as ProviderGigItem[] })),
      ]);
      setServices(svcRes.services);
      const existing = profRes.provider;
      setProfile(existing);
      setBookings(bookRes.bookings);
      setSlots(availRes.slots);
      setGigs(gigsRes.gigs);
      if (!gigServiceId && svcRes.services.length > 0) {
        setGigServiceId(svcRes.services[0]._id);
      }
      if (!gigAreas && existing?.areasServed.length) {
        setGigAreas(existing.areasServed.join(', '));
      }
      if (!existing && !activeTab) {
        setTab('profile');
      }

      if (existing) {
        setProviderName(existing.providerName);
        setServiceId(
          typeof existing.serviceId === 'object'
            ? existing.serviceId._id
            : existing.serviceId
        );
        setAreasServed(existing.areasServed.join(', '));
        setYearsExperience(String(existing.yearsExperience));
        setContactPhone(existing.contactPhone);
        setContactEmail(existing.contactEmail);
        setDescription(existing.description);
      } else if (svcRes.services.length > 0 && !serviceId) {
        setServiceId(svcRes.services[0]._id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load provider profile.'
      );
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (lastBookingEventAt > 0) {
      void loadData();
      onApplicationUpdated?.();
    }
  }, [lastBookingEventAt, loadData, onApplicationUpdated]);

  async function handleStatusTransition(bookingId: string, status: BookingStatus) {
    setError(null);
    setSuccess(null);
    setUpdatingBookingId(bookingId);
    try {
      const res = await updateBookingStatusApi(bookingId, {
        status,
        note: `Updated to ${status} by provider`,
      });
      setSuccess(res.message);
      await loadData();
      onApplicationUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update job status.');
    } finally {
      setUpdatingBookingId(null);
    }
  }

  async function handleAddSlot(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setAddingSlot(true);
    try {
      await addMyAvailabilityApi({ date: slotDate, slot: slotTime });
      setSuccess(`Added availability slot ${slotDate} (${slotTime}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add availability slot.');
    } finally {
      setAddingSlot(false);
    }
  }

  async function handleCreateGig(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setCreatingGig(true);
    try {
      const res = await createMyGigApi({
        title: gigTitle,
        serviceId: gigServiceId,
        pricePkr: Number(gigPricePkr),
        areasServed: gigAreas,
        description: gigDescription,
      });
      setSuccess(res.message);
      setGigTitle('');
      setGigDescription('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create gig.');
    } finally {
      setCreatingGig(false);
    }
  }

  async function handleDeleteGig(gigId: string) {
    setError(null);
    setSuccess(null);
    try {
      const res = await deleteMyGigApi(gigId);
      setSuccess(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete gig.');
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!serviceId) {
      setError('Please select a service category.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitProviderApplicationApi({
        providerName,
        serviceId,
        areasServed,
        yearsExperience: Number(yearsExperience),
        contactPhone,
        contactEmail,
        description,
      });
      setProfile(res.provider);
      setSuccess(res.message);
      onApplicationUpdated?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to submit application.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading provider onboarding status...
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {success && (
        <Alert>
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      )}

      {tab === 'jobs' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Assigned Bookings</CardTitle>
            <CardDescription>
              Accept incoming requests and update job progress in real time
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {bookings.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">
                No jobs assigned yet. Once verified, customers can book your services.
              </p>
            ) : (
              bookings.map((booking) => {
                const actions = PROVIDER_NEXT_ACTIONS[booking.status] ?? [];
                return (
                  <div
                    key={booking._id}
                    className="rounded-lg border bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold">
                            {booking.trackingNumber}
                          </span>
                          <Badge>{booking.status}</Badge>
                          <Badge variant="outline">{booking.paymentStatus}</Badge>
                        </div>
                        <p className="mt-1 font-medium">
                          {booking.serviceId?.serviceName || 'Service'} —{' '}
                          {booking.customerId?.name || 'Customer'}
                        </p>
                        <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-3 mt-1">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" />
                            {booking.area} — {booking.address}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            {new Date(booking.scheduledFor).toLocaleString()}
                          </span>
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold">
                          Rs. {booking.quotedPricePkr.toLocaleString()}
                        </p>
                        {booking.customerId?.phone && (
                          <p className="text-xs text-muted-foreground">
                            {booking.customerId.phone}
                          </p>
                        )}
                      </div>
                    </div>

                    {booking.notes && (
                      <p className="text-xs text-muted-foreground rounded bg-zinc-50 px-2.5 py-1.5">
                        Note: {booking.notes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {actions.map((action) => (
                        <Button
                          key={action.status}
                          size="sm"
                          variant={action.variant ?? 'default'}
                          disabled={updatingBookingId === booking._id}
                          onClick={() =>
                            void handleStatusTransition(booking._id, action.status)
                          }
                        >
                          {action.label}
                        </Button>
                      ))}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setTimelineBookingId(booking._id)}
                      >
                        <History className="h-3.5 w-3.5" />
                        Timeline
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'gigs' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Create Service Gig</CardTitle>
              <CardDescription>
                Publish multiple service offerings (gigs) that customers can click and book directly
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleCreateGig}>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="gig-title">Gig Title</Label>
                    <Input
                      id="gig-title"
                      required
                      minLength={3}
                      placeholder="e.g. Split AC Gas Refill & Deep Wash"
                      value={gigTitle}
                      onChange={(e) => setGigTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="gig-service">Service Category</Label>
                    <select
                      id="gig-service"
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      value={gigServiceId}
                      onChange={(e) => setGigServiceId(e.target.value)}
                      required
                    >
                      {services.map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.category} — {s.serviceName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="gig-price">Fixed / Starting Price (PKR)</Label>
                    <Input
                      id="gig-price"
                      type="number"
                      min={0}
                      required
                      value={gigPricePkr}
                      onChange={(e) => setGigPricePkr(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="gig-areas">Areas Served (comma-separated)</Label>
                    <Input
                      id="gig-areas"
                      required
                      placeholder="DHA, Clifton, Gulshan-e-Iqbal"
                      value={gigAreas}
                      onChange={(e) => setGigAreas(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="gig-desc">What&apos;s Included</Label>
                  <textarea
                    id="gig-desc"
                    rows={3}
                    required
                    minLength={5}
                    placeholder="Describe what is included in this service gig..."
                    className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    value={gigDescription}
                    onChange={(e) => setGigDescription(e.target.value)}
                  />
                </div>

                <Button type="submit" size="sm" disabled={creatingGig}>
                  <Plus className="h-4 w-4" />
                  {creatingGig ? 'Publishing...' : 'Publish Gig'}
                </Button>
              </CardContent>
            </form>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Your Published Gigs ({gigs.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {gigs.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No gigs published yet. Create your first service gig above.
                </p>
              ) : (
                gigs.map((gig) => (
                  <div
                    key={gig._id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-white p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-sm">{gig.title}</p>
                        <Badge variant="outline">{gig.category}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {gig.description}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {gig.areasServed.map((area) => (
                          <Badge key={area} variant="secondary" className="text-[11px]">
                            {area}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-sm">
                        Rs. {gig.pricePkr.toLocaleString()}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => void handleDeleteGig(gig._id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'availability' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add Availability Slot</CardTitle>
              <CardDescription>
                Publish open time windows so customers can book your schedule
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleAddSlot}>
              <CardContent className="flex flex-wrap items-end gap-4">
                <div className="space-y-2">
                  <Label htmlFor="slot-date">Date</Label>
                  <Input
                    id="slot-date"
                    type="date"
                    required
                    value={slotDate}
                    onChange={(e) => setSlotDate(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="slot-time">Time Slot</Label>
                  <Input
                    id="slot-time"
                    placeholder="10:00-12:00"
                    required
                    value={slotTime}
                    onChange={(e) => setSlotTime(e.target.value)}
                  />
                </div>
                <Button type="submit" size="sm" disabled={addingSlot}>
                  <Plus className="h-4 w-4" />
                  {addingSlot ? 'Adding...' : 'Add Slot'}
                </Button>
              </CardContent>
            </form>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Published Slots</CardTitle>
            </CardHeader>
            <CardContent>
              {slots.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No availability slots added yet.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {slots.map((s) => (
                    <div
                      key={s._id}
                      className="flex items-center justify-between rounded-md border bg-white px-3 py-2 text-sm"
                    >
                      <div>
                        <p className="font-medium">{s.date}</p>
                        <p className="text-xs text-muted-foreground">{s.slot}</p>
                      </div>
                      <Badge variant={s.isBooked ? 'secondary' : 'outline'}>
                        {s.isBooked ? 'Booked' : 'Open'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'profile' && profile && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  Provider Verification Status
                  {profile.verificationStatus === 'Verified' && (
                    <Badge className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
                      <BadgeCheck className="h-3.5 w-3.5" />
                      Verified
                    </Badge>
                  )}
                  {profile.verificationStatus === 'Pending' && (
                    <Badge variant="secondary">Pending Review</Badge>
                  )}
                  {profile.verificationStatus === 'Rejected' && (
                    <Badge variant="destructive">Rejected</Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  {profile.verificationStatus === 'Verified'
                    ? 'Your profile is live and visible to customers on Sahulat.'
                    : profile.verificationStatus === 'Pending'
                    ? 'An administrator will review your documents shortly.'
                    : 'Please review the feedback below and resubmit your application.'}
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-3 text-sm">
            {profile.verificationStatus === 'Rejected' &&
              profile.rejectionReason && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    Rejection reason: {profile.rejectionReason}
                  </AlertDescription>
                </Alert>
              )}

            {profile.documents.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Uploaded Verification Documents ({profile.documents.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {profile.documents.map((doc) => (
                    <a
                      key={doc.publicId}
                      href={doc.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border bg-zinc-50 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100"
                    >
                      <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                      {doc.originalName}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'profile' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {profile
                ? 'Update / Resubmit Provider Application'
                : 'Submit Provider Onboarding Application'}
            </CardTitle>
          <CardDescription>
            Submit your business details, service category, and areas served for admin verification
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {success && (
              <Alert>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <AlertDescription>{success}</AlertDescription>
              </Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="prov-name">Business / Provider Name</Label>
                <Input
                  id="prov-name"
                  required
                  value={providerName}
                  onChange={(e) => setProviderName(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="prov-service">Primary Service</Label>
                <select
                  id="prov-service"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={serviceId}
                  onChange={(e) => setServiceId(e.target.value)}
                  required
                >
                  {services.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.category} — {s.serviceName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="prov-areas">Areas Served (comma-separated)</Label>
                <Input
                  id="prov-areas"
                  placeholder="DHA Phase 6, Clifton, Gulshan-e-Iqbal"
                  required
                  value={areasServed}
                  onChange={(e) => setAreasServed(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="prov-exp">Years of Experience</Label>
                <Input
                  id="prov-exp"
                  type="number"
                  min={0}
                  max={60}
                  required
                  value={yearsExperience}
                  onChange={(e) => setYearsExperience(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="prov-phone">Contact Phone</Label>
                <Input
                  id="prov-phone"
                  placeholder="+92-300-1234567"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="prov-email">Contact Email</Label>
                <Input
                  id="prov-email"
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="prov-desc">Experience &amp; Service Description</Label>
              <textarea
                id="prov-desc"
                rows={3}
                required
                minLength={10}
                placeholder="Describe your tools, certifications, and expertise..."
                className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  {profile ? 'Resubmit Application' : 'Submit Application'}
                </>
              )}
            </Button>
          </CardContent>
        </form>
      </Card>
      )}

      <BookingTimelineDialog
        bookingId={timelineBookingId}
        open={Boolean(timelineBookingId)}
        onOpenChange={(open) => !open && setTimelineBookingId(null)}
      />
    </div>
  );
}
