import { isNativeAndroid } from './androidBridge';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);

/**
 * Resolves and validates the API base URL.
 * - On native Android APK builds, rejects localhost/loopback and non-HTTPS URLs so production APKs never fail against unreachable local servers.
 * - On Web, empty string means same-origin relative `/api/*` requests.
 */
export function resolveApiBaseUrl(rawUrl?: string, nativeAndroid = isNativeAndroid()): string {
  const candidate = (rawUrl ?? '').trim().replace(/\/+$/, '');
  if (!candidate) return '';

  try {
    const parsed = new URL(candidate);
    if (nativeAndroid) {
      if (parsed.protocol !== 'https:') return '';
      if (LOCAL_HOSTNAMES.has(parsed.hostname.toLowerCase())) return '';
      return parsed.origin + parsed.pathname.replace(/\/+$/, '');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function getConfiguredApiBaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_API_BASE_URL as string | undefined)
      : undefined;
  return resolveApiBaseUrl(envUrl, isNativeAndroid());
}

/**
 * Resolves a full API URL for a given `/api/...` path.
 * - Returns relative `/api/...` on Web when no explicit base URL is configured.
 * - Returns `https://.../api/...` on Android when `VITE_API_BASE_URL` is configured.
 * - Returns `null` on standalone native Android when no production HTTPS backend URL is configured,
 *   signaling client modules to use standalone on-device fallbacks.
 */
export function resolveApiUrl(
  path: string,
  envUrl?: string,
  nativeAndroid = isNativeAndroid()
): string | null {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const raw =
    envUrl !== undefined
      ? envUrl
      : typeof import.meta !== 'undefined' && import.meta.env
        ? (import.meta.env.VITE_API_BASE_URL as string | undefined)
        : undefined;

  const base = resolveApiBaseUrl(raw, nativeAndroid);
  if (nativeAndroid) {
    return base ? `${base}${normalizedPath}` : null;
  }
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function hasRemoteBackendApi(): boolean {
  return resolveApiUrl('/api/health') !== null;
}
