import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Briefcase,
  Clock,
  Globe,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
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
import { AdminWorkspace } from '@/components/workspaces/AdminWorkspace';
import { CustomerWorkspace } from '@/components/workspaces/CustomerWorkspace';
import { ProviderWorkspace } from '@/components/workspaces/ProviderWorkspace';
import { useAuth } from '@/context/AuthContext';
import {
  getAdminOverviewApi,
  getCustomerOverviewApi,
  getProviderOverviewApi,
  type AdminOverview,
  type CustomerOverview,
  type ProviderOverview,
} from '@/lib/api';

type RoleOverview = CustomerOverview | ProviderOverview | AdminOverview;

function formatTimestamp(iso: string | null): string {
  if (!iso) return 'Not recorded yet';
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
}

function formatPkr(amount: number): string {
  return `Rs. ${amount.toLocaleString()}`;
}

export function DashboardPage() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [refreshing, setRefreshing] = useState(false);
  const [overview, setOverview] = useState<RoleOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!user) return;
    setOverviewLoading(true);
    setOverviewError(null);

    try {
      if (user.role === 'customer') {
        setOverview(await getCustomerOverviewApi());
      } else if (user.role === 'provider') {
        setOverview(await getProviderOverviewApi());
      } else {
        setOverview(await getAdminOverviewApi());
      }
    } catch (err) {
      setOverviewError(
        err instanceof Error ? err.message : 'Failed to load workspace stats.'
      );
    } finally {
      setOverviewLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (!user) return null;

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refreshUser(), loadOverview()]);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-900 text-zinc-50 shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight">
                  Sahulat — {user.name}
                </h1>
                <Badge className="capitalize">{user.role}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Role-based workspace connected to MongoDB Atlas
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
              />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
          </div>
        </header>

        {overviewError && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{overviewError}</AlertDescription>
          </Alert>
        )}

        {overviewLoading ? (
          <Card>
            <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading live {user.role} workspace metrics...
            </CardContent>
          </Card>
        ) : (
          overview && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {overview.role === 'customer' && (
                <>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription className="flex items-center gap-1.5">
                        <Wallet className="h-3.5 w-3.5" />
                        Sahulat Wallet
                      </CardDescription>
                      <CardTitle className="text-2xl">
                        {formatPkr(overview.walletBalancePkr)}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Total Bookings</CardDescription>
                      <CardTitle className="text-2xl">
                        {overview.totalBookings}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Active Services</CardDescription>
                      <CardTitle className="text-2xl">
                        {overview.activeServices}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription className="flex items-center gap-1.5">
                        <Bell className="h-3.5 w-3.5" />
                        Unread Alerts
                      </CardDescription>
                      <CardTitle className="text-2xl">
                        {overview.unreadNotifications}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                </>
              )}

              {overview.role === 'provider' && (
                <>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Verification Status</CardDescription>
                      <CardTitle className="text-xl">
                        <Badge
                          variant={
                            overview.verificationStatus === 'Verified'
                              ? 'default'
                              : overview.verificationStatus === 'Rejected'
                              ? 'destructive'
                              : 'secondary'
                          }
                        >
                          {overview.hasApplication
                            ? overview.verificationStatus
                            : 'Not Submitted'}
                        </Badge>
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription className="flex items-center gap-1.5">
                        <Briefcase className="h-3.5 w-3.5" />
                        Assigned Bookings
                      </CardDescription>
                      <CardTitle className="text-2xl">
                        {overview.assignedBookings}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Active Jobs</CardDescription>
                      <CardTitle className="text-2xl">
                        {overview.activeJobs}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription className="flex items-center gap-1.5">
                        <Bell className="h-3.5 w-3.5" />
                        Unread Alerts
                      </CardDescription>
                      <CardTitle className="text-2xl">
                        {overview.unreadNotifications}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                </>
              )}

              {overview.role === 'admin' && (
                <>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Total Users</CardDescription>
                      <CardTitle className="text-2xl">
                        {overview.totalUsers}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Pending Providers</CardDescription>
                      <CardTitle className="text-2xl">
                        {overview.pendingProviders}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Total Bookings</CardDescription>
                      <CardTitle className="text-2xl">
                        {overview.totalBookings}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription>Simulated Revenue</CardDescription>
                      <CardTitle className="text-2xl">
                        {formatPkr(overview.simulatedRevenuePkr)}
                      </CardTitle>
                    </CardHeader>
                  </Card>
                </>
              )}
            </div>
          )
        )}

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Account Details</CardTitle>
              <CardDescription>Stored in MongoDB Atlas</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <UserIcon className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">Full Name</p>
                  <p className="text-sm font-medium">{user.name}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">Email Address</p>
                  <p className="text-sm font-medium">{user.email}</p>
                </div>
              </div>
              {(user.area || user.city) && (
                <div className="flex items-center gap-3">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">Location</p>
                    <p className="text-sm font-medium">
                      {[user.area, user.city].filter(Boolean).join(', ')}
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Session Telemetry</CardTitle>
              <CardDescription>
                First login, last login, and IP tracking
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">
                    First Logged In
                  </p>
                  <p className="text-sm font-medium">
                    {formatTimestamp(user.firstLoggedInAt)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">
                    Last Logged In
                  </p>
                  <p className="text-sm font-medium">
                    {formatTimestamp(user.lastLoggedInAt)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Globe className="mt-0.5 h-4 w-4 text-muted-foreground" />
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">
                    Last Login IP Address
                  </p>
                  <Badge variant="secondary" className="font-mono">
                    {user.lastLoginIp || 'unknown'}
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {user.role === 'customer' && <CustomerWorkspace />}
        {user.role === 'provider' && (
          <ProviderWorkspace onApplicationUpdated={() => void loadOverview()} />
        )}
        {user.role === 'admin' && (
          <AdminWorkspace onDataChanged={() => void loadOverview()} />
        )}
      </div>
    </div>
  );
}
