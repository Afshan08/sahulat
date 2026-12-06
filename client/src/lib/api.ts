export type UserRole = 'customer' | 'provider' | 'admin';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  walletBalancePkr: number;
  phone: string | null;
  area: string | null;
  city: string | null;
  firstLoggedInAt: string | null;
  lastLoggedInAt: string | null;
  lastLoginIp: string | null;
  createdAt: string;
}

interface AuthResponse {
  message?: string;
  user: UserProfile;
}

const API_BASE = import.meta.env.VITE_API_URL || '';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  const data = (await response.json().catch(() => ({}))) as {
    message?: string;
  } & T;

  if (!response.ok) {
    throw new Error(data.message || 'Something went wrong. Please try again.');
  }

  return data;
}

export function signupApi(payload: {
  name: string;
  email: string;
  password: string;
  role?: UserRole;
  adminInviteCode?: string;
  phone?: string;
  area?: string;
  city?: string;
}): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginApi(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logoutApi(): Promise<{ message: string }> {
  return request<{ message: string }>('/api/auth/logout', {
    method: 'POST',
  });
}

export function getMeApi(): Promise<{ user: UserProfile }> {
  return request<{ user: UserProfile }>('/api/auth/me');
}

export interface CustomerOverview {
  role: 'customer';
  walletBalancePkr: number;
  totalBookings: number;
  activeBookings: number;
  unreadNotifications: number;
  activeServices: number;
}

export interface ProviderOverview {
  role: 'provider';
  hasApplication: boolean;
  verificationStatus: 'Pending' | 'Verified' | 'Rejected' | null;
  assignedBookings: number;
  activeJobs: number;
  unreadNotifications: number;
}

export interface AdminOverview {
  role: 'admin';
  totalUsers: number;
  pendingProviders: number;
  verifiedProviders: number;
  totalServices: number;
  totalBookings: number;
  simulatedRevenuePkr: number;
}

export function getCustomerOverviewApi(): Promise<CustomerOverview> {
  return request<CustomerOverview>('/api/customer/overview');
}

export function getProviderOverviewApi(): Promise<ProviderOverview> {
  return request<ProviderOverview>('/api/provider/overview');
}

export function getAdminOverviewApi(): Promise<AdminOverview> {
  return request<AdminOverview>('/api/admin/overview');
}

export interface ServiceItem {
  _id: string;
  externalServiceId?: string;
  category: string;
  serviceName: string;
  description: string;
  minPricePkr: number;
  maxPricePkr: number;
  isActive: boolean;
}

export interface ProviderDocument {
  url: string;
  publicId: string;
  originalName: string;
  mimeType: string;
  uploadedAt: string;
}

export interface ProviderProfile {
  _id: string;
  userId:
    | string
    | {
        _id: string;
        name: string;
        email: string;
        area?: string | null;
        city?: string | null;
        phone?: string | null;
      };
  providerName: string;
  serviceId:
    | string
    | {
        _id: string;
        category: string;
        serviceName: string;
        minPricePkr: number;
        maxPricePkr: number;
      };
  category: string;
  areasServed: string[];
  yearsExperience: number;
  description: string;
  contactPhone: string;
  contactEmail: string;
  verificationStatus: 'Pending' | 'Verified' | 'Rejected';
  rejectionReason: string | null;
  documents: ProviderDocument[];
  ratingAvg: number;
  ratingCount: number;
  joinedDate: string;
}

export function getServicesApi(category?: string): Promise<{ services: ServiceItem[] }> {
  const query = category ? `?category=${encodeURIComponent(category)}` : '';
  return request<{ services: ServiceItem[] }>(`/api/services${query}`);
}

export function createServiceApi(payload: {
  category: string;
  serviceName: string;
  description: string;
  minPricePkr: number;
  maxPricePkr: number;
}): Promise<{ message: string; service: ServiceItem }> {
  return request<{ message: string; service: ServiceItem }>('/api/services', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getVerifiedProvidersApi(params?: {
  category?: string;
  serviceId?: string;
  area?: string;
  search?: string;
}): Promise<{ providers: ProviderProfile[] }> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set('category', params.category);
  if (params?.serviceId) qs.set('serviceId', params.serviceId);
  if (params?.area) qs.set('area', params.area);
  if (params?.search) qs.set('search', params.search);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return request<{ providers: ProviderProfile[] }>(`/api/providers${query}`);
}

export function getMyProviderProfileApi(): Promise<{
  provider: ProviderProfile | null;
}> {
  return request<{ provider: ProviderProfile | null }>('/api/providers/me');
}

export function submitProviderApplicationApi(payload: {
  providerName: string;
  serviceId: string;
  areasServed: string;
  yearsExperience: number;
  contactPhone: string;
  contactEmail: string;
  description: string;
}): Promise<{ message: string; provider: ProviderProfile }> {
  return request<{ message: string; provider: ProviderProfile }>(
    '/api/providers/apply',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function getAdminProvidersApi(
  status?: 'Pending' | 'Verified' | 'Rejected'
): Promise<{ providers: ProviderProfile[] }> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return request<{ providers: ProviderProfile[] }>(
    `/api/providers/admin/list${query}`
  );
}

export function verifyProviderApi(
  providerId: string,
  payload: { status: 'Verified' | 'Rejected'; rejectionReason?: string }
): Promise<{ message: string; provider: ProviderProfile }> {
  return request<{ message: string; provider: ProviderProfile }>(
    `/api/providers/admin/${providerId}/verify`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export type BookingStatus =
  | 'Requested'
  | 'Accepted'
  | 'On the way'
  | 'In Progress'
  | 'Completed'
  | 'Cancelled';

export interface AvailabilitySlot {
  _id: string;
  providerId: string;
  date: string;
  slot: string;
  isBooked: boolean;
}

export interface BookingItem {
  _id: string;
  trackingNumber: string;
  customerId: {
    _id: string;
    name: string;
    email: string;
    phone?: string | null;
    area?: string | null;
    city?: string | null;
  };
  providerId: {
    _id: string;
    providerName: string;
    category: string;
    contactPhone: string;
    verificationStatus: string;
    userId: string;
    ratingAvg?: number;
  };
  serviceId: {
    _id: string;
    category: string;
    serviceName: string;
    minPricePkr: number;
    maxPricePkr: number;
  };
  area: string;
  address: string;
  bookedAt: string;
  scheduledFor: string;
  status: BookingStatus;
  quotedPricePkr: number;
  paymentStatus: 'Unpaid' | 'Paid' | 'Refunded';
  refundEligible: boolean;
  notes: string;
  createdAt: string;
}

export interface BookingHistoryEntry {
  _id: string;
  bookingId: string;
  oldStatus: string | null;
  newStatus: string;
  changedBy: {
    _id: string;
    name: string;
    role: UserRole;
    email: string;
  };
  note: string;
  changedAt: string;
}

export interface PaymentReceipt {
  _id: string;
  paymentReference: string;
  amountPkr: number;
  method: string;
  idempotencyKey: string;
  status: 'Succeeded' | 'Failed' | 'Refunded';
  paidAt: string;
  customerId?: {
    _id: string;
    name: string;
    email: string;
    area?: string | null;
    city?: string | null;
  };
  bookingId: {
    _id: string;
    trackingNumber: string;
    area: string;
    address: string;
    scheduledFor: string;
    status: BookingStatus;
    quotedPricePkr: number;
    paymentStatus: string;
    serviceId?: { category: string; serviceName: string };
    providerId?: { providerName: string; contactPhone: string };
  };
}

export interface NotificationItem {
  _id: string;
  recipientId: string;
  type: string;
  title: string;
  message: string;
  relatedBookingId: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface AdminAnalyticsResponse {
  summary: {
    totalUsers: number;
    totalServices: number;
    totalBookings: number;
    pendingProviders: number;
    verifiedProviders: number;
    rejectedProviders: number;
    simulatedRevenuePkr: number;
    paidTransactionsCount: number;
  };
  bookingsByStatus: Array<{
    status: string;
    count: number;
    totalQuotedPkr: number;
  }>;
  bookingsByCategory: Array<{
    category: string;
    count: number;
    totalQuotedPkr: number;
  }>;
  bookingsByArea: Array<{
    area: string;
    count: number;
    totalQuotedPkr: number;
  }>;
  recentRequests: Array<{
    _id: string;
    ticketId?: string;
    customerName: string;
    email: string;
    bookingTrackingId: string | null;
    subject: string;
    message: string;
    status: string;
    submittedAt: string;
  }>;
}

export function getProviderAvailabilityApi(
  providerId: string
): Promise<{ slots: AvailabilitySlot[] }> {
  return request<{ slots: AvailabilitySlot[] }>(
    `/api/providers/${providerId}/availability`
  );
}

export interface ProviderGigItem {
  _id: string;
  providerId:
    | string
    | {
        _id: string;
        providerName: string;
        category: string;
        areasServed: string[];
        yearsExperience: number;
        ratingAvg: number;
        ratingCount: number;
        verificationStatus: 'Pending' | 'Verified' | 'Rejected';
      };
  serviceId:
    | string
    | {
        _id: string;
        category: string;
        serviceName: string;
        minPricePkr: number;
        maxPricePkr: number;
      };
  title: string;
  category: string;
  description: string;
  pricePkr: number;
  areasServed: string[];
  isActive: boolean;
  createdAt: string;
}

export function getProviderGigsApi(params?: {
  category?: string;
  serviceId?: string;
  area?: string;
  search?: string;
}): Promise<{ gigs: ProviderGigItem[] }> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set('category', params.category);
  if (params?.serviceId) qs.set('serviceId', params.serviceId);
  if (params?.area) qs.set('area', params.area);
  if (params?.search) qs.set('search', params.search);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return request<{ gigs: ProviderGigItem[] }>(`/api/providers/gigs${query}`);
}

export function getMyGigsApi(): Promise<{ gigs: ProviderGigItem[] }> {
  return request<{ gigs: ProviderGigItem[] }>('/api/providers/me/gigs');
}

export function createMyGigApi(payload: {
  title: string;
  serviceId: string;
  description: string;
  pricePkr: number;
  areasServed: string;
}): Promise<{ message: string; gig: ProviderGigItem }> {
  return request<{ message: string; gig: ProviderGigItem }>(
    '/api/providers/me/gigs',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function deleteMyGigApi(gigId: string): Promise<{ message: string }> {
  return request<{ message: string }>(
    `/api/providers/me/gigs/${encodeURIComponent(gigId)}`,
    { method: 'DELETE' }
  );
}

export function getMyAvailabilityApi(): Promise<{ slots: AvailabilitySlot[] }> {
  return request<{ slots: AvailabilitySlot[] }>('/api/providers/me/availability');
}

export function addMyAvailabilityApi(payload: {
  date: string;
  slot: string;
}): Promise<{ slot: AvailabilitySlot }> {
  return request<{ slot: AvailabilitySlot }>('/api/providers/me/availability', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createBookingApi(payload: {
  providerId: string;
  serviceId?: string;
  scheduledFor: string;
  area: string;
  address: string;
  quotedPricePkr?: number;
  notes?: string;
  slotId?: string;
}): Promise<{ message: string; booking: BookingItem }> {
  return request<{ message: string; booking: BookingItem }>('/api/bookings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getBookingsApi(params?: {
  status?: string;
  area?: string;
  search?: string;
}): Promise<{ bookings: BookingItem[] }> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.area) qs.set('area', params.area);
  if (params?.search) qs.set('search', params.search);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return request<{ bookings: BookingItem[] }>(`/api/bookings${query}`);
}

export function getBookingDetailsApi(id: string): Promise<{
  booking: BookingItem;
  history: BookingHistoryEntry[];
  payment: { _id: string; paymentReference: string; amountPkr: number } | null;
  review: { _id: string; rating: number; comment: string } | null;
}> {
  return request(`/api/bookings/${encodeURIComponent(id)}`);
}

export function updateBookingStatusApi(
  id: string,
  payload: { status: BookingStatus; note?: string }
): Promise<{
  message: string;
  booking: BookingItem;
  historyEntry: BookingHistoryEntry;
}> {
  return request(`/api/bookings/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function submitBookingReviewApi(
  bookingId: string,
  payload: { rating: number; comment: string }
): Promise<{ message: string }> {
  return request(`/api/bookings/${encodeURIComponent(bookingId)}/review`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getWalletApi(): Promise<{
  walletBalancePkr: number;
  payments: PaymentReceipt[];
}> {
  return request('/api/payments/wallet');
}

export function payForBookingApi(payload: {
  bookingId: string;
  idempotencyKey: string;
}): Promise<{
  idempotentReplay: boolean;
  message: string;
  payment: PaymentReceipt;
  walletBalancePkr: number;
}> {
  return request('/api/payments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getPaymentReceiptApi(
  paymentId: string
): Promise<{ receipt: PaymentReceipt }> {
  return request(`/api/payments/${encodeURIComponent(paymentId)}/receipt`);
}

export function getNotificationsApi(): Promise<{
  notifications: NotificationItem[];
  unreadCount: number;
}> {
  return request('/api/notifications');
}

export function markNotificationReadApi(
  id: string
): Promise<{ notification: NotificationItem; unreadCount: number }> {
  return request(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
  });
}

export function markAllNotificationsReadApi(): Promise<{
  message: string;
  unreadCount: number;
}> {
  return request('/api/notifications/read-all', {
    method: 'PATCH',
  });
}

export function getAdminAnalyticsApi(params?: {
  area?: string;
  status?: string;
}): Promise<AdminAnalyticsResponse> {
  const qs = new URLSearchParams();
  if (params?.area) qs.set('area', params.area);
  if (params?.status) qs.set('status', params.status);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return request<AdminAnalyticsResponse>(`/api/admin/analytics${query}`);
}

export function createSupportRequestApi(payload: {
  customerName: string;
  email: string;
  bookingTrackingId?: string;
  subject: string;
  message: string;
}): Promise<{ message: string }> {
  return request<{ message: string }>('/api/admin/support-requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface ChatReplyResponse {
  reply: string;
  sessionId: string;
  toolsUsed: string[];
  contextSummary: {
    isAuthenticated: boolean;
    userName: string | null;
  };
}

export function sendChatMessageApi(payload: {
  message: string;
  sessionId: string;
  currentPage: string;
}): Promise<ChatReplyResponse> {
  return request<ChatReplyResponse>('/api/chat', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function resetChatSessionApi(
  sessionId: string
): Promise<{ message: string }> {
  return request<{ message: string }>('/api/chat/reset', {
    method: 'POST',
    body: JSON.stringify({ sessionId }),
  });
}
