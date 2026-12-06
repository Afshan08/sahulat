import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  BarChart3,
  Briefcase,
  Check,
  FileText,
  History,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  Wrench,
  X,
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
import { useSocket } from '@/context/SocketContext';
import {
  createServiceApi,
  getAdminAnalyticsApi,
  getAdminProvidersApi,
  getBookingsApi,
  getServicesApi,
  verifyProviderApi,
  type AdminAnalyticsResponse,
  type BookingItem,
  type ProviderProfile,
  type ServiceItem,
} from '@/lib/api';

type StatusFilter = 'All' | 'Pending' | 'Verified' | 'Rejected';
type AdminTab = 'analytics' | 'bookings' | 'providers' | 'services';

export function AdminWorkspace({
  activeTab,
  onDataChanged,
}: {
  activeTab?: AdminTab;
  onTabChange?: (tab: AdminTab) => void;
  onDataChanged?: () => void;
}) {
  const { lastBookingEventAt } = useSocket();
  const tab = activeTab ?? 'analytics';
  const [filter, setFilter] = useState<StatusFilter>('All');
  const [providerSearch, setProviderSearch] = useState('');
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});

  // Analytics & bookings state
  const [analytics, setAnalytics] = useState<AdminAnalyticsResponse | null>(null);
  const [analyticsArea, setAnalyticsArea] = useState('');
  const [analyticsStatus, setAnalyticsStatus] = useState('');
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('');
  const [timelineBookingId, setTimelineBookingId] = useState<string | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);

  // Add service form state
  const [category, setCategory] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [description, setDescription] = useState('');
  const [minPricePkr, setMinPricePkr] = useState('1500');
  const [maxPricePkr, setMaxPricePkr] = useState('4000');
  const [serviceMsg, setServiceMsg] = useState<string | null>(null);
  const [creatingService, setCreatingService] = useState(false);

  const loadProviders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [provRes, analyticsRes, bookRes, svcRes] = await Promise.allSettled([
        getAdminProvidersApi(),
        getAdminAnalyticsApi({
          area: analyticsArea.trim() || undefined,
          status: analyticsStatus || undefined,
        }),
        getBookingsApi({
          status: bookingStatusFilter || undefined,
          search: bookingSearch.trim() || undefined,
        }),
        getServicesApi(),
      ]);

      const errors: string[] = [];
      if (provRes.status === 'fulfilled') {
        setProviders(provRes.value.providers);
      } else {
        errors.push(provRes.reason?.message || 'Failed to load providers.');
      }

      if (analyticsRes.status === 'fulfilled') {
        setAnalytics(analyticsRes.value);
      } else {
        errors.push(analyticsRes.reason?.message || 'Failed to load analytics.');
      }

      if (bookRes.status === 'fulfilled') {
        setBookings(bookRes.value.bookings);
      } else {
        errors.push(bookRes.reason?.message || 'Failed to load bookings.');
      }

      if (svcRes.status === 'fulfilled') {
        setServices(svcRes.value.services);
      } else {
        errors.push(svcRes.reason?.message || 'Failed to load services.');
      }

      if (errors.length > 0) {
        setError(errors.join(' '));
      }
    } finally {
      setLoading(false);
    }
  }, [analyticsArea, analyticsStatus, bookingStatusFilter, bookingSearch]);

  const providerCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      All: providers.length,
      Pending: 0,
      Verified: 0,
      Rejected: 0,
    };
    for (const p of providers) {
      counts[p.verificationStatus] += 1;
    }
    return counts;
  }, [providers]);

  const filteredProviders = useMemo(() => {
    const q = providerSearch.trim().toLowerCase();
    return providers.filter((p) => {
      if (filter !== 'All' && p.verificationStatus !== filter) {
        return false;
      }
      if (!q) return true;
      const svc = typeof p.serviceId === 'object' ? p.serviceId : null;
      const applicant = typeof p.userId === 'object' ? p.userId : null;
      const haystack = [
        p.providerName,
        p.contactEmail,
        applicant?.email ?? '',
        p.category,
        svc?.serviceName ?? '',
        ...p.areasServed,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [providers, filter, providerSearch]);

  useEffect(() => {
    void loadProviders();
  }, [loadProviders]);

  useEffect(() => {
    if (lastBookingEventAt > 0) {
      void loadProviders();
    }
  }, [lastBookingEventAt, loadProviders]);

  async function handleVerify(
    providerId: string,
    status: 'Verified' | 'Rejected'
  ) {
    setActionId(providerId);
    setError(null);
    try {
      const res = await verifyProviderApi(providerId, {
        status,
        rejectionReason:
          status === 'Rejected' ? rejectionReasons[providerId] : undefined,
      });
      setProviders((prev) =>
        prev.map((p) => (p._id === providerId ? res.provider : p))
      );
      onDataChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update verification.'
      );
    } finally {
      setActionId(null);
    }
  }

  async function handleAddService(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setServiceMsg(null);
    setError(null);
    setCreatingService(true);
    try {
      const res = await createServiceApi({
        category,
        serviceName,
        description,
        minPricePkr: Number(minPricePkr),
        maxPricePkr: Number(maxPricePkr),
      });
      setServiceMsg(`Created service "${res.service.serviceName}".`);
      setCategory('');
      setServiceName('');
      setDescription('');
      await loadProviders();
      onDataChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create service.'
      );
    } finally {
      setCreatingService(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading && (
        <div className="flex items-center gap-2 rounded-lg border bg-white px-4 py-3 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading admin workspace data...
        </div>
      )}

      {tab === 'analytics' && analytics && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">
                    Marketplace Analytics
                  </CardTitle>
                  <CardDescription>
                    Live MongoDB aggregations across bookings, categories, areas, and revenue
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Input
                    placeholder="Filter area..."
                    className="h-8 w-40 text-xs"
                    value={analyticsArea}
                    onChange={(e) => setAnalyticsArea(e.target.value)}
                  />
                  <select
                    className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
                    value={analyticsStatus}
                    onChange={(e) => setAnalyticsStatus(e.target.value)}
                  >
                    <option value="">All Statuses</option>
                    <option value="Requested">Requested</option>
                    <option value="Accepted">Accepted</option>
                    <option value="On the way">On the way</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              <div className="rounded-lg border p-3 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  By Status
                </p>
                {analytics.bookingsByStatus.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No bookings.</p>
                ) : (
                  analytics.bookingsByStatus.map((row) => (
                    <div key={row.status} className="flex justify-between text-sm">
                      <span>{row.status}</span>
                      <span className="font-mono text-xs">
                        {row.count} • Rs. {row.totalQuotedPkr.toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-lg border p-3 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  By Category
                </p>
                {analytics.bookingsByCategory.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No bookings.</p>
                ) : (
                  analytics.bookingsByCategory.map((row) => (
                    <div key={row.category} className="flex justify-between text-sm">
                      <span>{row.category}</span>
                      <span className="font-mono text-xs">
                        {row.count} • Rs. {row.totalQuotedPkr.toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-lg border p-3 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Top Areas
                </p>
                {analytics.bookingsByArea.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No bookings.</p>
                ) : (
                  analytics.bookingsByArea.map((row) => (
                    <div key={row.area} className="flex justify-between text-sm">
                      <span>{row.area}</span>
                      <span className="font-mono text-xs">
                        {row.count} • Rs. {row.totalQuotedPkr.toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquare className="h-4 w-4" />
                Recent Customer Support Requests ({analytics.recentRequests.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {analytics.recentRequests.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No customer support requests submitted yet.
                </p>
              ) : (
                analytics.recentRequests.map((req) => (
                  <div key={req._id} className="rounded-lg border bg-white p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-sm">{req.subject}</p>
                      <div className="flex items-center gap-2">
                        {req.ticketId && (
                          <Badge variant="outline" className="font-mono text-xs">
                            {req.ticketId}
                          </Badge>
                        )}
                        {req.bookingTrackingId && (
                          <Badge variant="outline" className="font-mono text-xs">
                            {req.bookingTrackingId}
                          </Badge>
                        )}
                        <Badge variant="secondary">{req.status}</Badge>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {req.customerName} ({req.email}) •{' '}
                      {new Date(req.submittedAt).toLocaleString()}
                    </p>
                    <p className="text-sm text-zinc-700">{req.message}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'bookings' && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">All Marketplace Bookings</CardTitle>
                <CardDescription>
                  Inspect customer bookings, payment states, and audit timelines
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search ID or area..."
                    className="h-8 w-44 pl-8 text-xs"
                    value={bookingSearch}
                    onChange={(e) => setBookingSearch(e.target.value)}
                  />
                </div>
                <select
                  className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
                  value={bookingStatusFilter}
                  onChange={(e) => setBookingStatusFilter(e.target.value)}
                >
                  <option value="">All Statuses</option>
                  <option value="Requested">Requested</option>
                  <option value="Accepted">Accepted</option>
                  <option value="On the way">On the way</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {bookings.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">
                No bookings match the current filter.
              </p>
            ) : (
              bookings.map((b) => (
                <div
                  key={b._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold">
                        {b.trackingNumber}
                      </span>
                      <Badge>{b.status}</Badge>
                      <Badge variant="outline">{b.paymentStatus}</Badge>
                    </div>
                    <p className="text-sm font-medium">
                      {b.serviceId?.serviceName || 'Service'} —{' '}
                      {b.customerId?.name || 'Customer'} →{' '}
                      {b.providerId?.providerName || 'Provider'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {b.area} • {new Date(b.scheduledFor).toLocaleString()} • Rs.{' '}
                      {b.quotedPricePkr.toLocaleString()}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setTimelineBookingId(b._id)}
                  >
                    <History className="h-3.5 w-3.5" />
                    Timeline
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'providers' && (
        <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">
                Provider Applications Review
              </CardTitle>
              <CardDescription>
                Review provider details and approve or reject applicants
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search provider, email, area..."
                  className="h-8 w-52 pl-8 text-xs"
                  value={providerSearch}
                  onChange={(e) => setProviderSearch(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['All', 'Pending', 'Verified', 'Rejected'] as StatusFilter[]).map(
                  (statusTab) => (
                    <Button
                      key={statusTab}
                      size="sm"
                      variant={filter === statusTab ? 'default' : 'outline'}
                      onClick={() => setFilter(statusTab)}
                    >
                      {statusTab} ({providerCounts[statusTab]})
                    </Button>
                  )
                )}
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading provider applications...
            </div>
          ) : filteredProviders.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              No provider applications found for filter &ldquo;{filter}&rdquo;
              {providerSearch.trim() ? ` matching "${providerSearch.trim()}"` : ''}.
            </p>
          ) : (
            <div className="space-y-4">
              {filteredProviders.map((provider) => {
                const svc =
                  typeof provider.serviceId === 'object'
                    ? provider.serviceId
                    : null;
                const applicant =
                  typeof provider.userId === 'object' ? provider.userId : null;

                return (
                  <div
                    key={provider._id}
                    className="rounded-lg border bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold">
                            {provider.providerName}
                          </h3>
                          {provider.verificationStatus === 'Verified' ? (
                            <Badge className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
                              <BadgeCheck className="h-3 w-3" />
                              Verified
                            </Badge>
                          ) : provider.verificationStatus === 'Rejected' ? (
                            <Badge variant="destructive">Rejected</Badge>
                          ) : (
                            <Badge variant="secondary">Pending</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {svc
                            ? `${svc.category} — ${svc.serviceName}`
                            : provider.category}{' '}
                          • {provider.yearsExperience} yrs experience •{' '}
                          {provider.contactPhone} •{' '}
                          {applicant?.email || provider.contactEmail}
                        </p>
                      </div>
                    </div>

                    <p className="text-sm text-muted-foreground">
                      {provider.description}
                    </p>

                    <div className="flex flex-wrap gap-1.5">
                      {provider.areasServed.map((area) => (
                        <Badge key={area} variant="outline">
                          {area}
                        </Badge>
                      ))}
                    </div>

                    {provider.documents.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {provider.documents.map((doc) => (
                          <a
                            key={doc.publicId}
                            href={doc.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-md border bg-zinc-50 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100"
                          >
                            <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                            {doc.originalName}
                          </a>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <Input
                        placeholder="Optional rejection reason..."
                        className="max-w-xs text-xs"
                        value={rejectionReasons[provider._id] || ''}
                        onChange={(e) =>
                          setRejectionReasons((prev) => ({
                            ...prev,
                            [provider._id]: e.target.value,
                          }))
                        }
                      />
                      <Button
                        size="sm"
                        disabled={actionId === provider._id}
                        onClick={() => handleVerify(provider._id, 'Verified')}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Verify
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={actionId === provider._id}
                        onClick={() => handleVerify(provider._id, 'Rejected')}
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {tab === 'services' && (
        <div className="space-y-6">
          <Card>
        <CardHeader>
          <CardTitle className="text-base">Add Marketplace Service</CardTitle>
          <CardDescription>
            Create a new service category/offering stored in MongoDB
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleAddService}>
          <CardContent className="space-y-4">
            {serviceMsg && (
              <Alert>
                <AlertDescription>{serviceMsg}</AlertDescription>
              </Alert>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="svc-cat">Category</Label>
                <Input
                  id="svc-cat"
                  placeholder="Plumbing"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="svc-name">Service Name</Label>
                <Input
                  id="svc-name"
                  placeholder="Water Tank Cleaning"
                  required
                  value={serviceName}
                  onChange={(e) => setServiceName(e.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="svc-min">Min Price (PKR)</Label>
                <Input
                  id="svc-min"
                  type="number"
                  min={0}
                  required
                  value={minPricePkr}
                  onChange={(e) => setMinPricePkr(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="svc-max">Max Price (PKR)</Label>
                <Input
                  id="svc-max"
                  type="number"
                  min={0}
                  required
                  value={maxPricePkr}
                  onChange={(e) => setMaxPricePkr(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="svc-desc">Short Description</Label>
                <Input
                  id="svc-desc"
                  placeholder="Tank washing & chlorination"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>
            <Button type="submit" size="sm" disabled={creatingService}>
              <Plus className="h-4 w-4" />
              {creatingService ? 'Creating...' : 'Create Service'}
            </Button>
          </CardContent>
        </form>
      </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Active Marketplace Services ({services.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {services.map((svc) => (
                <div key={svc._id} className="rounded-lg border bg-white p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-sm">{svc.serviceName}</p>
                    <Badge variant="outline">{svc.category}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{svc.description}</p>
                  <p className="text-xs font-mono">
                    Rs. {svc.minPricePkr.toLocaleString()} – Rs.{' '}
                    {svc.maxPricePkr.toLocaleString()}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      <BookingTimelineDialog
        bookingId={timelineBookingId}
        open={Boolean(timelineBookingId)}
        onOpenChange={(open) => !open && setTimelineBookingId(null)}
      />
    </div>
  );
}
