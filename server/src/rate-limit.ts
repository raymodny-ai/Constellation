/**
 * Round-4 audit S3 — in-memory token-bucket rate limiter.
 *
 * Zero-dependency.  Three policies: `public`, `authed`, `sensitive`.
 * The bucket is a sliding-window counter (limit / windowMs); we keep
 * an LRU `Map` capped at 10 000 keys to bound memory.
 *
 * Why not a library:
 * - `hono-rate-limiter` adds a transitive dep, an upgrade surface, and
 *   we would still have to write the key-extraction + policy layer
 *   ourselves.
 * - We don't need a distributed bucket — Constellation is single-instance
 *   (per the v1 LAN-only promise).
 *
 * Mounted points (see server/src/index.ts):
 *   - `app.use('/api/v1/*', limiter('public'))` for routes that don't
 *     pass through `authMiddleware` (health, metrics, auth/setup).
 *     `/api/v1/_self/restart` is intentionally NOT covered.
 *   - `api.use('*', limiter('authed'))` on the authed sub-app.
 *   - The two sensitive routes (`/actions/:id/run`, `/secrets/:name/rotate`)
 *     get an extra `limiter('sensitive')` in front, layered *after*
 *     the authed one (so 401s still get the broader budget).
 */
import type { Context, MiddlewareHandler } from 'hono'
import { createHash } from 'node:crypto'

export type PolicyName = 'public' | 'authed' | 'sensitive'

export const POLICIES: Record<PolicyName, { limit: number; windowMs: number }> = {
  /** /health, /metrics, /auth/setup — keyed by remote IP. */
  public: { limit: 60, windowMs: 60_000 },
  /** Everything under /api/v1 behind the Bearer — keyed by token SHA-256 prefix. */
  authed: { limit: 600, windowMs: 60_000 },
  /** Action runs + secret rotates — keyed by token SHA-256 prefix. */
  sensitive: { limit: 10, windowMs: 60_000 },
}

/** Hard cap on the number of distinct keys we track.  LRU evicts on overflow. */
const MAX_KEYS = 10_000

interface Bucket {
  /** Sliding-window: list of hit timestamps (ms epoch) inside the current window. */
  hits: number[]
}

const BUCKETS = new Map<string, Bucket>()

function takeKey(policy: PolicyName, raw: string): string {
  return `${policy}:${raw}`
}

function pruneOldHits(hits: number[], now: number, windowMs: number): number[] {
  // Hits older than the window are dropped.  Hits are appended in
  // chronological order so we can drop from the head.
  const cutoff = now - windowMs
  let i = 0
  while (i < hits.length && hits[i] <= cutoff) i++
  return i === 0 ? hits : hits.slice(i)
}

function checkAndRecord(key: string, limit: number, windowMs: number, now: number): {
  allowed: boolean
  remaining: number
  retryAfterSec: number
} {
  let bucket = BUCKETS.get(key)
  if (!bucket) {
    bucket = { hits: [] }
    BUCKETS.set(key, bucket)
    // LRU bound.  Map iteration order is insertion order, so the
    // *first* key is the least recently used.  Evicting the head is
    // a coarse LRU; good enough for a DoS-bound single-instance limiter.
    if (BUCKETS.size > MAX_KEYS) {
      const oldest = BUCKETS.keys().next().value
      if (oldest) BUCKETS.delete(oldest)
    }
  }
  // Touch the entry to make it "recently used".
  BUCKETS.delete(key)
  BUCKETS.set(key, bucket)

  bucket.hits = pruneOldHits(bucket.hits, now, windowMs)
  if (bucket.hits.length >= limit) {
    const oldest = bucket.hits[0]!
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
    return { allowed: false, remaining: 0, retryAfterSec }
  }
  bucket.hits.push(now)
  return { allowed: true, remaining: limit - bucket.hits.length, retryAfterSec: 0 }
}

/**
 * Extract a stable identifier for the caller.
 * - For `public`: the socket's `remoteAddress` (we do NOT trust XFF
 *   by default in a LAN-only deployment).
 * - For `authed` / `sensitive`: the first 12 hex of `SHA-256` of the
 *   Bearer token — matches `getActiveTokenFingerprint()` in auth.ts
 *   so the audit log and the limiter share the same client identity.
 */
function extractKey(c: Context, policy: PolicyName): string {
  if (policy === 'public') {
    const raw = c.req.raw as unknown as { socket?: { remoteAddress?: string } }
    return raw.socket?.remoteAddress ?? 'unknown'
  }
  const header = c.req.header('authorization') ?? ''
  const token = header.replace(/^Bearer\s+/i, '').trim()
  return createHash('sha256').update(token).digest('hex').slice(0, 12)
}

/**
 * Build a Hono middleware that enforces `policy` against each request.
 * On reject: returns 429 with `Retry-After` and a small JSON body.
 */
export function limiter(policy: PolicyName): MiddlewareHandler {
  const cfg = POLICIES[policy]
  return async (c, next) => {
    const key = takeKey(policy, extractKey(c, policy))
    const verdict = checkAndRecord(key, cfg.limit, cfg.windowMs, Date.now())
    c.res.headers.set('x-ratelimit-limit', String(cfg.limit))
    c.res.headers.set('x-ratelimit-remaining', String(verdict.remaining))
    c.res.headers.set('x-ratelimit-policy', policy)
    if (!verdict.allowed) {
      c.res.headers.set('retry-after', String(verdict.retryAfterSec))
      return c.json(
        {
          error: 'rate_limited',
          policy,
          limit: cfg.limit,
          windowMs: cfg.windowMs,
          retryAfterSec: verdict.retryAfterSec,
        },
        429,
      )
    }
    await next()
  }
}

/** Test/admin helper — wipes the bucket map.  Not wired to a route. */
export function _resetBuckets(): void {
  BUCKETS.clear()
}
