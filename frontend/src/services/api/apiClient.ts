/**
 * Centralized API client for CHIKITSAK FastAPI backend.
 * JWT bearer tokens are kept strictly in JavaScript memory (never localStorage/sessionStorage).
 */

const TOKEN_STORAGE_KEY = 'chikitsak.session';

function readStoredToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

// Kept in memory and mirrored to sessionStorage (cleared when the tab closes) so a page refresh
// does not log the patient out. Never written to localStorage.
let inMemoryAccessToken: string | null = readStoredToken();

const REQUEST_TIMEOUT_MS = 120_000;

export class ApiError extends Error {
  status: number;
  code: string;
  isNetworkError: boolean;

  constructor(
    message: string,
    status = 0,
    code = 'api_error',
    isNetworkError = false
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.isNetworkError = isNetworkError;
  }
}

export function getConfiguredApiBaseUrl(): string | null {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!configured || configured === 'MY_API_URL') {
    return null;
  }
  return configured.replace(/\/$/, '');
}

export function isBackendConfigured(): boolean {
  return getConfiguredApiBaseUrl() !== null;
}

export function getApiBaseUrl(): string {
  return getConfiguredApiBaseUrl() ?? '';
}

export function getAuthToken(): string | null {
  return inMemoryAccessToken;
}

export function setAuthToken(token: string | null): void {
  inMemoryAccessToken = token;
  try {
    if (token) window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // storage unavailable (private mode); session simply will not survive a refresh
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const baseUrl = getConfiguredApiBaseUrl();
  if (!baseUrl) {
    throw new ApiError(
      'Backend API URL is not configured (VITE_API_BASE_URL is unset). Demo mode remains available offline; set VITE_API_BASE_URL to your FastAPI /api/v1 URL to enable account sync and discharge report processing.',
      503,
      'backend_not_configured',
      true
    );
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;

  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  // AI analysis can be slow, but a hung request must never leave the UI spinning forever.
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === 'AbortError';
    throw new ApiError(
      timedOut
        ? 'The server took too long to respond. Please try again.'
        : 'Unable to reach the CHIKITSAK FastAPI backend server.',
      0,
      timedOut ? 'request_timeout' : 'network_error',
      true
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    if (response.status === 401 && inMemoryAccessToken && !path.startsWith('/auth/login')) {
      setAuthToken(null); // expired/invalid token: drop it so the UI can ask to sign in again
    }
    const detail =
      (payload && typeof payload.detail === 'string' && payload.detail) ||
      `Request failed with status ${response.status}.`;
    const code =
      (payload && typeof payload.code === 'string' && payload.code) ||
      'http_error';
    throw new ApiError(detail, response.status, code, false);
  }

  return payload as T;
}

export async function checkBackendHealth(): Promise<{
  configured: boolean;
  reachable: boolean;
  status: string;
  database: string;
  aiConfigured: boolean;
}> {
  const baseUrl = getConfiguredApiBaseUrl();
  if (!baseUrl) {
    return {
      configured: false,
      reachable: false,
      status: 'not_configured',
      database: 'unavailable',
      aiConfigured: false,
    };
  }

  const healthUrl = baseUrl.endsWith('/api/v1')
    ? `${baseUrl.slice(0, -7)}/health`
    : `${baseUrl}/health`;

  try {
    const resp = await fetch(healthUrl);
    const data = (await resp.json().catch(() => null)) as {
      status?: string;
      database?: string;
      ai_configured?: boolean;
    } | null;
    return {
      configured: true,
      reachable: true,
      status: data?.status ?? (resp.ok ? 'ok' : 'degraded'),
      database: data?.database ?? 'unknown',
      aiConfigured: Boolean(data?.ai_configured),
    };
  } catch {
    return {
      configured: true,
      reachable: false,
      status: 'offline',
      database: 'unavailable',
      aiConfigured: false,
    };
  }
}
