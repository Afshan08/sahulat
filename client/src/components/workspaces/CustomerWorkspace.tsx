import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Loader2,
  MapPin,
  Search,
  Star,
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
import {
  getServicesApi,
  getVerifiedProvidersApi,
  type ProviderProfile,
  type ServiceItem,
} from '@/lib/api';

export function CustomerWorkspace() {
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [areaFilter, setAreaFilter] = useState('');
  const [searchText, setSearchText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMarketplace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [svcRes, provRes] = await Promise.all([
        getServicesApi(),
        getVerifiedProvidersApi({
          category: selectedCategory || undefined,
          area: areaFilter.trim() || undefined,
          search: searchText.trim() || undefined,
        }),
      ]);
      setServices(svcRes.services);
      setProviders(provRes.providers);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load marketplace data.'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, areaFilter, searchText]);

  useEffect(() => {
    void loadMarketplace();
  }, [loadMarketplace]);

  const categories = useMemo(
    () => Array.from(new Set(services.map((s) => s.category))),
    [services]
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Browse Services &amp; Verified Providers</CardTitle>
          <CardDescription>
            Live catalog of active services and admin-verified professionals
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

          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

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
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
