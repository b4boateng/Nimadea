// Set NEXT_PUBLIC_API_URL when the backend is not on this machine (for example a
// deployed site, or opening the app from a phone).
const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");
const TOKEN_KEY = "nimadea_auth_token";
export const AUTH_CHANGED_EVENT = "nimadea-auth-changed";

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

export function clearAuthToken(): void {
  window.localStorage.removeItem(TOKEN_KEY);
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

/** Picks the most useful message out of a Django REST framework error body. */
export function errorMessage(data: unknown, fallback: string): string {
  if (!data || typeof data !== "object") return fallback;
  const body = data as Record<string, unknown>;
  const keys = ["error", "detail", "non_field_errors", ...Object.keys(body)];
  for (const key of keys) {
    const value = body[key];
    const text = Array.isArray(value) ? value[0] : value;
    if (typeof text === "string") return text;
  }
  return fallback;
}

export function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = getAuthToken();
  headers.set("Accept", "application/json");
  if (token) headers.set("Authorization", `Token ${token}`);

  return fetch(apiUrl(path), { ...init, headers }).then((response) => {
    if (
      response.status === 401 &&
      typeof window !== "undefined" &&
      !window.location.pathname.startsWith("/auth")
    ) {
      clearAuthToken();
      // The API helper has no access to a Next router instance.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/auth");
    }
    return response;
  });
}
