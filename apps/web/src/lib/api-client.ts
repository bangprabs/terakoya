import type { ApiResponse, PaginationMeta } from "@terakoya/shared";
import type { StoredTokens } from "./types";

export const TOKEN_STORAGE_KEY = "terakoya_tokens";
export const AUTH_CLEARED_EVENT = "terakoya:auth-cleared";

const DEFAULT_API_BASE_URL = "http://localhost:4000/api/v1";

export function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim() || DEFAULT_API_BASE_URL;
  return raw.replace(/\/+$/, "");
}

export function getApiOrigin(): string {
  const base = getApiBaseUrl();
  try {
    return new URL(base).origin;
  } catch {
    return base.replace(/\/api\/v1$/, "");
  }
}

export function getFileUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return "";
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const normalized = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${getApiOrigin()}${normalized}`;
}

export function getStoredTokens(): StoredTokens | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredTokens>;
    if (
      typeof parsed.accessToken === "string" &&
      parsed.accessToken.length > 0 &&
      typeof parsed.refreshToken === "string" &&
      parsed.refreshToken.length > 0
    ) {
      return {
        accessToken: parsed.accessToken,
        refreshToken: parsed.refreshToken,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredTokens(tokens: StoredTokens): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

export function clearStoredTokens(emitEvent = false): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  if (emitEvent) {
    window.dispatchEvent(new Event(AUTH_CLEARED_EVENT));
  }
}

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface RequestOptions extends Omit<RequestInit, "body"> {
  skipAuth?: boolean;
  skipRefresh?: boolean;
  query?: Record<string, string | number | boolean | undefined | null>;
}

const AUTH_NO_REFRESH_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
];

let refreshInFlight: Promise<StoredTokens | null> | null = null;

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${getApiBaseUrl()}${normalizedPath}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

async function performTokenRefresh(): Promise<StoredTokens | null> {
  if (refreshInFlight) return refreshInFlight;

  const current = getStoredTokens();
  if (!current?.refreshToken) {
    clearStoredTokens(true);
    return null;
  }

  refreshInFlight = (async () => {
    try {
      const response = await fetch(buildUrl("/auth/refresh"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });

      if (!response.ok) {
        clearStoredTokens(true);
        return null;
      }

      const payload = (await response.json()) as ApiResponse<{
        accessToken: string;
        refreshToken: string;
      }>;

      if (
        !payload.success ||
        !payload.data?.accessToken ||
        !payload.data?.refreshToken
      ) {
        clearStoredTokens(true);
        return null;
      }

      const nextTokens: StoredTokens = {
        accessToken: payload.data.accessToken,
        refreshToken: payload.data.refreshToken,
      };
      setStoredTokens(nextTokens);
      return nextTokens;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function requestEnvelope<T>(
  method: string,
  path: string,
  body?: unknown,
  opts: RequestOptions = {},
  isRetry = false
): Promise<{ data: T; meta?: PaginationMeta }> {
  const headers = new Headers(opts.headers);
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  if (!isFormData && body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (!opts.skipAuth) {
    const tokens = getStoredTokens();
    if (tokens?.accessToken) {
      headers.set("Authorization", `Bearer ${tokens.accessToken}`);
    }
  }

  const response = await fetch(buildUrl(path, opts.query), {
    ...opts,
    method,
    headers,
    body: isFormData
      ? (body as FormData)
      : body !== undefined
        ? JSON.stringify(body)
        : undefined,
  });

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const isAuthNoRefresh = AUTH_NO_REFRESH_PATHS.some((p) =>
    normalizedPath.startsWith(p)
  );

  if (
    response.status === 401 &&
    !opts.skipAuth &&
    !opts.skipRefresh &&
    !isAuthNoRefresh &&
    !isRetry
  ) {
    const refreshed = await performTokenRefresh();
    if (refreshed) {
      return requestEnvelope<T>(method, path, body, opts, true);
    }
  }

  let parsed: ApiResponse<T> | null = null;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    parsed = (await response.json()) as ApiResponse<T>;
  }

  if (!response.ok || (parsed && !parsed.success)) {
    if (parsed && !parsed.success) {
      throw new ApiClientError(
        parsed.error.code,
        parsed.error.message,
        response.status,
        parsed.error.details
      );
    }
    throw new ApiClientError(
      "REQUEST_FAILED",
      response.status >= 500
        ? "Terjadi gangguan pada server. Silakan coba lagi."
        : "Permintaan gagal diproses. Silakan coba lagi.",
      response.status
    );
  }

  if (!parsed || !parsed.success) {
    throw new ApiClientError(
      "INVALID_RESPONSE",
      "Format respons server tidak sesuai.",
      response.status
    );
  }

  return { data: parsed.data, meta: parsed.meta };
}

export const apiClient = {
  async get<T>(path: string, opts?: RequestOptions): Promise<T> {
    const res = await requestEnvelope<T>("GET", path, undefined, opts);
    return res.data;
  },

  async getPaginated<T>(
    path: string,
    opts?: RequestOptions
  ): Promise<{ items: T; meta?: PaginationMeta }> {
    const res = await requestEnvelope<T>("GET", path, undefined, opts);
    return { items: res.data, meta: res.meta };
  },

  async post<T>(path: string, body?: unknown, opts?: RequestOptions): Promise<T> {
    const res = await requestEnvelope<T>("POST", path, body, opts);
    return res.data;
  },

  async patch<T>(path: string, body?: unknown, opts?: RequestOptions): Promise<T> {
    const res = await requestEnvelope<T>("PATCH", path, body, opts);
    return res.data;
  },

  async put<T>(path: string, body?: unknown, opts?: RequestOptions): Promise<T> {
    const res = await requestEnvelope<T>("PUT", path, body, opts);
    return res.data;
  },

  async del<T>(path: string, opts?: RequestOptions): Promise<T> {
    const res = await requestEnvelope<T>("DELETE", path, undefined, opts);
    return res.data;
  },

  async upload<T>(
    path: string,
    formData: FormData,
    opts?: RequestOptions
  ): Promise<T> {
    const res = await requestEnvelope<T>("POST", path, formData, opts);
    return res.data;
  },

  getFileUrl,
};
