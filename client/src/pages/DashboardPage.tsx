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
import { NotificationBell } from '@/components/NotificationBell';
import { AdminWorkspace } from '@/components/workspaces/AdminWorkspace';
import { CustomerWorkspace } from '@/components/workspaces/CustomerWorkspace';
import { ProviderWorkspace } from '@/components/workspaces/ProviderWorkspace';
import { useAuth } from '@/context/AuthContext';
import { useSocket } from '@/context/SocketContext';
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
  const { lastBookingEventAt } = useSocket();
  const navigate = useNavigate();

  const [refreshing, setRefreshing] = useState(false);
  const [overview, setOverview] = useState<RoleOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [customerTab, setCustomerTab] = useState<'browse' | 'bookings' | 'wallet' | 'support'>('browse');
  const [providerTab, setProviderTab] = useState<'jobs' | 'gigs' | 'availability' | 'profile'>('jobs');
  const [adminTab, setAdminTab] = useState<'analytics' | 'bookings' | 'providers' | 'services'>('analytics');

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

  useEffect(() => {
    if (lastBookingEventAt > 0) {
      void loadOverview();
    }
  }, [lastBookingEventAt, loadOverview]);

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

  const navItems =
    user.role === 'customer'
      ? [
          { id: 'browse', label: 'Find Services' },
          { id: 'bookings', label: 'My Bookings' },
          { id: 'wallet', label: 'Wallet' },
          { id: 'support', label: 'Support' },
        ]
      : user.role === 'provider'
      ? [
          { id: 'jobs', label: 'Assigned Jobs' },
          { id: 'gigs', label: 'My Gigs' },
          { id: 'availability', label: 'Availability' },
          { id: 'profile', label: 'Profile & Verification' },
        ]
      : [
          { id: 'analytics', label: 'Analytics' },
          { id: 'bookings', label: 'Bookings' },
          { id: 'providers', label: 'Providers' },
          { id: 'services', label: 'Services' },
        ];

  const activeNavId =
    user.role === 'customer'
      ? customerTab
      : user.role === 'provider'
      ? providerTab
      : adminTab;

  function handleNavSelect(id: string) {
    if (user?.role === 'customer') {
      setCustomerTab(id as typeof customerTab);
    } else if (user?.role === 'provider') {
      setProviderTab(id as typeof providerTab);
    } else {
      setAdminTab(id as typeof adminTab);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50">
      <nav className="sticky top-0 z-30 border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-zinc-50 shadow-sm">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold tracking-tight">
                    Sahulat
                  </span>
                  <Badge variant="secondary" className="capitalize text-[11px]">
                    {user.role}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-none">
                  {user.name}
                </p>
              </div>
            </div>

            <div className="hidden md:flex items-center gap-1 rounded-lg bg-zinc-100 p-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavSelect(item.id)}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    activeNavId === item.id
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <NotificationBell />
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>

        <div className="flex md:hidden items-center gap-1 overflow-x-auto border-t px-4 py-2">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavSelect(item.id)}
              className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                activeNavId === item.id
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">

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

        {!(user.role === 'customer' && customerTab === 'browse') && (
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
        )}

        {user.role === 'customer' && (
          <CustomerWorkspace
            activeTab={customerTab}
            onTabChange={setCustomerTab}
            onDataChanged={() => void loadOverview()}
          />
        )}
        {user.role === 'provider' && (
          <ProviderWorkspace
            activeTab={providerTab}
            onTabChange={setProviderTab}
            onApplicationUpdated={() => void loadOverview()}
          />
        )}
        {user.role === 'admin' && (
          <AdminWorkspace
            activeTab={adminTab}
            onTabChange={setAdminTab}
            onDataChanged={() => void loadOverview()}
          />
        )}
      </div>
    </div>
  );
}
