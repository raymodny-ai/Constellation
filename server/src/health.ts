/**
 * /api/v1/health — aggregated state from all manifest-driven sources.
 * Public route (no auth) per PRD §5.3.  The TopBar <StatusDot> polls
 * this every 10s.
 *
 * Round-3 audit H5 — periodic background probe:
 *  · A 30-second timer probes every `data-widget` endpoint once and
 *    caches the result.  Synchronous `/api/v1/health` reads return
 *    the cached snapshot, so a stalled manifest endpoint never makes
 *    the dashboard itself hang.  A `stale` flag in the response tells
 *    the client to show the banner when the probe is lagging.
 *  · The probe is owned by a single `setInterval` whose handle is
 *    `unref()`'d so it never keeps the process alive on shutdown.
 */
import type { Hono } from 'hono'
import { listManifests } from './modules.js'
import { logger } from './logger.js'

interface HealthSnapshot {
  ok: boolean
  overall: 'ok' | 'degraded' | 'down' | 'unknown'
  modules: { id: string; ok: boolean; status: number; error?: string }[]
  ms: number
  ts: string
  /** ISO timestamp of the *next* scheduled probe (advisory). */
  nextProbeAt: string
  /** True when the cached value is older than 2× the probe interval. */
  stale: boolean
}

const PROBE_INTERVAL_MS = 30_000
const STALE_AFTER_MS = PROBE_INTERVAL_MS * 2

let snapshot: HealthSnapshot = {
  ok: true,
  overall: 'unknown',
  modules: [],
  ms: 0,
  ts: new Date(0).toISOString(),
  nextProbeAt: new Date(Date.now() + PROBE_INTERVAL_MS).toISOString(),
  stale: true,
}

async function runProbe(): Promise<HealthSnapshot> {
  const t0 = Date.now()
  const manifests = listManifests()
  const checks = await Promise.all(
    manifests
      .filter((m) => m.type === 'data-widget' && m.endpoint)
      .map(async (m) => {
        try {
          const r = await fetch(m.endpoint!, { signal: AbortSignal.timeout(2000) })
          return { id: m.id, ok: r.ok, status: r.status }
        } catch (err) {
          return { id: m.id, ok: false, status: 0, error: (err as Error).message }
        }
      }),
  )
  const overall = checks.every((c) => c.ok)
    ? 'ok'
    : checks.some((c) => c.ok)
    ? 'degraded'
    : checks.length === 0
    ? 'unknown'
    : 'down'
  return {
    ok: overall !== 'down',
    overall,
    modules: checks,
    ms: Date.now() - t0,
    ts: new Date().toISOString(),
    nextProbeAt: new Date(Date.now() + PROBE_INTERVAL_MS).toISOString(),
    stale: false,
  }
}

let timer: NodeJS.Timeout | undefined

/**
 * Stop the periodic health probe.  Idempotent — safe to call when
 * the probe was never started or was already stopped.  Used by the
 * round-4 A5 graceful-shutdown orchestrator in `server/src/index.ts`.
 */
export function stopHealthProbe(): void {
  if (timer) {
    clearInterval(timer)
    timer = undefined
  }
}

/**
 * Start the 30-second probe.  Safe to call exactly once at boot.
 * Returns the same `stopHealthProbe` function for tests.
 */
export function startHealthProbe(): () => void {
  if (timer) return stopHealthProbe
  // Fire the first probe immediately so /health has data on the
  // very first request after boot, then settle into the interval.
  void runProbe()
    .then((s) => {
      snapshot = s
      if (s.overall === 'degraded' || s.overall === 'down') {
        logger.warn({ overall: s.overall, failing: s.modules.filter((m) => !m.ok).map((m) => m.id) }, 'health_probe_initial')
      }
    })
    .catch((err) => logger.error({ err: (err as Error).message }, 'health_probe_initial_failed'))
  timer = setInterval(() => {
    runProbe()
      .then((s) => {
        snapshot = s
        if (s.overall === 'degraded' || s.overall === 'down') {
          logger.warn(
            { overall: s.overall, failing: s.modules.filter((m) => !m.ok).map((m) => m.id) },
            'health_probe_degraded',
          )
        }
      })
      .catch((err) => logger.error({ err: (err as Error).message }, 'health_probe_failed'))
  }, PROBE_INTERVAL_MS)
  timer.unref?.()
  return stopHealthProbe
}

export function getHealthSnapshot(): HealthSnapshot {
  const age = Date.now() - Date.parse(snapshot.ts)
  return { ...snapshot, stale: age > STALE_AFTER_MS }
}

export function registerHealthRoute({ modulesDir: _modulesDir }: { modulesDir: string }) {
  return [
    // Synchronous read of the cached snapshot.
    (c: any) => c.json(getHealthSnapshot()),
    // `?fresh=1` forces a one-shot probe (still subject to 2s/endpoint timeout).
    async (c: any) => {
      if (c.req.query('fresh') === '1') {
        snapshot = await runProbe()
      }
      return c.json(getHealthSnapshot())
    },
  ] as const
}
