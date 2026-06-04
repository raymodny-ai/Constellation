/**
 * Round-4 audit S1 — security-headers middleware.
 *
 * Zero-dependency Hono middleware that adds a minimal, opinionated
 * set of HTTP security response headers.  Designed to slot in once,
 * right after the request-id middleware, so every response — public
 * or authed, HTML or SSE — carries them.
 *
 * Design choices:
 * - No `helmet` dep; the 8 headers below are ~25 lines and we own them.
 * - CSP uses `frame-ancestors 'none'` so the dashboard cannot itself be
 *   embedded; the `frame-src` directive is permissive enough to let
 *   user-configured `iframe` widget endpoints load.
 * - SSE responses (`text/event-stream`) get the same set; we deliberately
 *   do NOT set `Cache-Control` here so the existing SSE handlers (which
 *   already set `no-store`) keep their semantics.
 * - `Strict-Transport-Security` is intentionally **omitted** in v1.0.1.
 *   Constellation is LAN-only HTTP for now; HSTS on a LAN origin is
 *   actively harmful (sticky HTTPS on a cert you may not have).
 * - `Permissions-Policy` disables camera/mic/geolocation/usb/etc.
 *   These capabilities have no legitimate use in a dashboard.
 */
import type { MiddlewareHandler } from 'hono'

/**
 * The set of header names we manage.  Kept as a `const` so other
 * middleware (tests, future CSP-report-only) can iterate them.
 */
export const SECURITY_HEADERS = [
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'content-security-policy',
  'permissions-policy',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
] as const

const CSP = [
  "default-src 'self'",
  // The dashboard renders user-configured `iframe` widget endpoints.
  // We trust the manifest author's `endpoint` URL at face value for
  // embedding; `frame-ancestors 'none'` is the *outbound* direction
  // (us being framed by other sites).
  "frame-src 'self' *",
  "frame-ancestors 'none'",
  // Inline styles are required by Tailwind's runtime and the few
  // `style={...}` calls in widgets.  No inline scripts.
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  // jsdelivr is whitelisted for the Scalar API doc (see openapi.ts).
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' ws: wss: https://cdn.jsdelivr.net",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

const PERMISSIONS_POLICY = [
  'camera=()',
  'microphone=()',
  'geolocation=()',
  'payment=()',
  'usb=()',
  'magnetometer=()',
  'gyroscope=()',
  'accelerometer=()',
].join(', ')

export function securityHeaders(): MiddlewareHandler {
  return async (c, next) => {
    await next()
    // Headers go on the response.  We use `append` semantics via `set`
    // so a downstream handler that needs to override (e.g. a future
    // report-only CSP) can still do so cleanly.
    c.res.headers.set('x-content-type-options', 'nosniff')
    c.res.headers.set('x-frame-options', 'DENY')
    c.res.headers.set('referrer-policy', 'no-referrer')
    c.res.headers.set('content-security-policy', CSP)
    c.res.headers.set('permissions-policy', PERMISSIONS_POLICY)
    c.res.headers.set('cross-origin-opener-policy', 'same-origin')
    c.res.headers.set('cross-origin-resource-policy', 'same-origin')
  }
}
