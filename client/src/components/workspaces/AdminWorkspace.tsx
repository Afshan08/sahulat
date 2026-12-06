import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Check,
  FileText,
  Loader2,
  Plus,
  X,
} from 'lucide-react';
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
import {
  createServiceApi,
  getAdminProvidersApi,
  verifyProviderApi,
  type ProviderProfile,
} from '@/lib/api';

type StatusFilter = 'All' | 'Pending' | 'Verified' | 'Rejected';

export function AdminWorkspace({
  onDataChanged,
}: {
  onDataChanged?: () => void;
}) {
  const [filter, setFilter] = useState<StatusFilter>('All');
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});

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
      const res = await getAdminProvidersApi(
        filter === 'All' ? undefined : filter
      );
      setProviders(res.providers);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load provider applications.'
      );
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadProviders();
  }, [loadProviders]);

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
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">
                Provider Applications Review
              </CardTitle>
              <CardDescription>
                Inspect uploaded verification documents and approve or reject applicants
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['All', 'Pending', 'Verified', 'Rejected'] as StatusFilter[]).map(
                (tab) => (
                  <Button
                    key={tab}
                    size="sm"
                    variant={filter === tab ? 'default' : 'outline'}
                    onClick={() => setFilter(tab)}
                  >
                    {tab}
                  </Button>
                )
              )}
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
          ) : providers.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              No provider applications found for filter &ldquo;{filter}&rdquo;.
            </p>
          ) : (
            <div className="space-y-4">
              {providers.map((provider) => {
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
    </div>
  );
}
