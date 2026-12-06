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

export async function submitProviderApplicationApi(
  formData: FormData
): Promise<{ message: string; provider: ProviderProfile }> {
  const response = await fetch(`${API_BASE}/api/providers/apply`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });

  const data = (await response.json().catch(() => ({}))) as {
    message?: string;
    provider?: ProviderProfile;
  };

  if (!response.ok || !data.provider) {
    throw new Error(data.message || 'Failed to submit provider application.');
  }

  return { message: data.message || 'Submitted.', provider: data.provider };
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
