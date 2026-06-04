/**
 * /api/v1/health — aggregated state from all manifest-driven sources.
 * Public route (no auth) per PRD §5.3.  The TopBar <StatusDot> polls
 * this every 10s.
 */
import type { Hono } from 'hono'
import { listManifests } from './modules.js'

export function registerHealthRoute({ modulesDir }: { modulesDir: string }) {
  return [
    async (c: any) => {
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
      const overall = checks.every((c) => c.ok) ? 'ok' : checks.some((c) => c.ok) ? 'degraded' : 'down'
      return c.json({
        ok: overall !== 'down',
        overall,
        modules: checks,
        ms: Date.now() - t0,
        ts: new Date().toISOString(),
      })
    },
  ] as const
}
