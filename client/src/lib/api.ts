import axios, { AxiosError } from 'axios';

const TOKEN_STORAGE_KEY = 'opspulse_auth_token';

const apiBaseUrl = import.meta.env.VITE_API_URL || '/api/v1';

export const api = axios.create({
  baseURL: apiBaseUrl,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

let onUnauthorizedCallback: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorizedCallback = handler;
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const requestUrl = error.config?.url || '';
    const isLoginRequest = requestUrl.includes('/auth/login');
    if (error.response?.status === 401 && !isLoginRequest && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    return Promise.reject(error);
  }
);

interface ApiErrorPayload {
  error?: string;
  message?: string;
  details?: Array<{ field?: string; message?: string }>;
}

export function getApiErrorMessage(error: unknown, fallback = 'Request failed'): string {
  if (axios.isAxiosError<ApiErrorPayload | string>(error)) {
    const status = error.response?.status;
    const data = error.response?.data;

    if (typeof data === 'string') {
      const trimmed = data.trim();
      if (trimmed && !trimmed.startsWith('<')) {
        return trimmed;
      }
      if (status && status >= 500) {
        return 'Backend API unavailable. Ensure the OpsPulse server is running.';
      }
    }

    if (data && typeof data === 'object') {
      if (data.details && data.details.length > 0) {
        const detailText = data.details
          .map((d) => d.message)
          .filter(Boolean)
          .join('. ');
        if (detailText) return detailText;
      }
      if (data.error) return data.error;
      if (data.message) return data.message;
    }

    if (error.code === 'ERR_NETWORK' || (status && status >= 502)) {
      return 'Backend API unavailable. Ensure the OpsPulse server is running.';
    }
    if (error.message) return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}
