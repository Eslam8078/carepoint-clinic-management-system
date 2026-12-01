const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export type Membership = { clinicId: string; clinicName: string; timezone: string; role: string };

/** Access token lives in memory only (never localStorage). The refresh token is an httpOnly cookie. */
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
export const setAccessToken = (token: string | null) => { accessToken = token; };
export const getAccessToken = () => accessToken;
export const getClinicId = () => sessionStorage.getItem('clinic_id');
export const setClinicId = (id: string | null) => { if (id) sessionStorage.setItem('clinic_id', id); else sessionStorage.removeItem('clinic_id'); };

const CSRF = { 'X-Requested-With': 'carepoint' };

export type SessionResult = { user: any; token: string; memberships: Membership[] };

/** Tries to get a new access token from the refresh cookie. Concurrent callers share one request. */
export function refreshSession(): Promise<SessionResult | null> {
  return fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include', headers: CSRF })
    .then(async (r) => {
      if (!r.ok) return null;
      const body = await r.json();
      setAccessToken(body.data.token);
      return body.data as SessionResult;
    })
    .catch(() => null);
}

async function silentRefresh(): Promise<boolean> {
  refreshing ??= refreshSession().then((r) => !!r).finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T>(path: string, options: RequestInit = {}, retried = false): Promise<T> {
  const clinicId = getClinicId();
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...CSRF,
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(clinicId ? { 'X-Clinic-Id': clinicId } : {}),
      ...options.headers,
    },
  });
  if (response.status === 401 && !retried && !path.startsWith('/auth/')) {
    if (await silentRefresh()) return api<T>(path, options, true);
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error?.message ?? 'Request failed');
  return body.data as T;
}
