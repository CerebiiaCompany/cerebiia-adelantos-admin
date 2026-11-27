import { API_BASE_URL } from "./config";
import { ApiError, buildTooManyRequestsMessage, parseApiErrorMessage } from "./errors";
import { rateLimited, scheduleApiRequest } from "./rate-limit";
import type { RefreshResponse } from "./types";
import { clearAuthSession, getAccessToken, getRefreshToken, updateTokens } from "@/lib/auth-storage";

type ApiRequestOptions = RequestInit & {
  auth?: boolean;
};

const NO_REFRESH_PATHS = ["/auth/login/", "/auth/refresh/"];

let refreshInFlight: Promise<boolean> | null = null;

async function refreshAccessTokenOnce(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const refresh = getRefreshToken();
    if (!refresh) return false;

    try {
      const data = await executeRequest<RefreshResponse>("/auth/refresh/", {
        method: "POST",
        body: JSON.stringify({ refresh }),
      });
      updateTokens({ access: data.access, refresh: data.refresh });
      return true;
    } catch {
      clearAuthSession();
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function executeRequest<T>(path: string, options: ApiRequestOptions): Promise<T> {
  const { auth = false, headers: initHeaders, ...init } = options;
  const headers = new Headers(initHeaders);

  if (!headers.has("Content-Type") && init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (auth) {
    const token = getAccessToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
    });
  } catch {
    throw new ApiError(
      0,
      "No se pudo conectar con el servidor. Verifica que el backend esté activo en el puerto 8000.",
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const body = text ? safeJsonParse(text) : null;

  if (!response.ok) {
    const message =
      response.status === 429
        ? buildTooManyRequestsMessage(response.headers.get("Retry-After"))
        : parseApiErrorMessage(response.status, body);
    throw new ApiError(response.status, message, body);
  }

  return body as T;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
  isRetry = false,
): Promise<T> {
  const method = options.method ?? "GET";

  const run = async (): Promise<T> => {
    try {
      return await executeRequest<T>(path, options);
    } catch (error) {
      if (
        !isRetry &&
        options.auth &&
        error instanceof ApiError &&
        error.status === 401 &&
        !NO_REFRESH_PATHS.includes(path.split("?")[0] ?? path)
      ) {
        const refreshed = await refreshAccessTokenOnce();
        if (refreshed) {
          // Evitar dedupe GET: si reusáramos la misma key, el retry esperaría
          // la promesa original (401) y nunca enviaría el token nuevo.
          return rateLimited(() => executeRequest<T>(path, options));
        }
      }
      throw error;
    }
  };

  return scheduleApiRequest(method, path, run);
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export type ApiDownloadResult = {
  blob: Blob;
  filename: string | null;
  headers: Headers;
};

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/** Igual que `apiRequest` pero para respuestas binarias (p. ej. Excel). */
export async function apiDownload(
  path: string,
  options: ApiRequestOptions = {},
  isRetry = false,
): Promise<ApiDownloadResult> {
  const { auth = false, headers: initHeaders, ...init } = options;
  const headers = new Headers(initHeaders);
  if (!headers.has("Content-Type") && init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (auth) {
    const token = getAccessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "No se pudo conectar con el servidor.");
  }

  if (response.status === 401 && auth && !isRetry) {
    const refreshed = await refreshAccessTokenOnce();
    if (refreshed) return apiDownload(path, options, true);
  }

  if (!response.ok) {
    const text = await response.text();
    const body = text ? safeJsonParse(text) : null;
    const message =
      response.status === 429
        ? buildTooManyRequestsMessage(response.headers.get("Retry-After"))
        : parseApiErrorMessage(response.status, body);
    throw new ApiError(response.status, message, body);
  }

  return {
    blob: await response.blob(),
    filename: filenameFromDisposition(response.headers.get("Content-Disposition")),
    headers: response.headers,
  };
}
