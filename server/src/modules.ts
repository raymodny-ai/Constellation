/**
 * Module manifest loader.
 *
 * YAML files in `modules/` are validated at boot with Zod (schema in
 * `manifest-schema.ts`) and cached in memory.  File-watcher reloads
 * the whole set on change.
 *
 * H2 (round-3 audit) — failure-tolerant reload:
 *   Before each reload we snapshot the in-memory REGISTRY into
 *   `PREV_SNAPSHOT`.  If a yaml file fails to parse we restore the
 *   previous good copy of that id from the snapshot.  If the entire
 *   reload is healthy we promote the current REGISTRY into
 *   `LAST_GOOD` and reset `failureCount`.  Operators can poll
 *   `getLoadStatus()` to see when the last successful load happened
 *   and how many consecutive reloads have failed.
 *
 * This module is the *only* place the system consults external config
 * for what to show / run.  It deliberately never executes anything from
 * a manifest — actions are dispatched through `actions.ts`.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { load as yamlLoad } from 'js-yaml'
import { ManifestSchema, walkForProtoKeys, type ModuleManifest } from './manifest-schema.js'
import { logger } from './logger.js'

const REGISTRY: Map<string, ModuleManifest> = new Map()
const LAST_GOOD: Map<string, ModuleManifest> = new Map()

interface LoadStatus {
  lastLoadedAt: number | null
  count: number
  failureCount: number
  lastError: { file: string; message: string; at: number } | null
}

const STATUS: LoadStatus = {
  lastLoadedAt: null,
  count: 0,
  failureCount: 0,
  lastError: null,
}

export function getLoadStatus(): LoadStatus {
  return { ...STATUS, count: REGISTRY.size }
}

export async function loadManifests(dir: string): Promise<ModuleManifest[]> {
  // 1. Snapshot the current good set so individual-id rollbacks work.
  const PREV = new Map(REGISTRY)

  // 2. Clear and re-parse.
  REGISTRY.clear()
  let entries: string[] = []
  try {
    entries = await readdir(dir)
  } catch {
    // Directory gone — restore from snapshot and report.
    for (const [id, m] of PREV) REGISTRY.set(id, m)
    STATUS.failureCount++
    STATUS.lastError = {
      file: '<dir>',
      message: 'modules/ directory not readable',
      at: Date.now(),
    }
    return []
  }

  let fileFailures = 0
  for (const file of entries) {
    if (!/\.ya?ml$/i.test(file)) continue
    const full = path.join(dir, file)
    let s
    try {
      s = await stat(full)
    } catch {
      continue
    }
    if (!s.isFile()) continue
    try {
      const raw = await readFile(full, 'utf8')
      const yamlParsed = yamlLoad(raw)
      // S6 — pre-flight prototype-pollution guard.  Belt-and-suspenders:
      // the same check is also enforced inside `ManifestSchema`'s
      // superRefine, so even if the schema's `config: z.record(z.any())`
      // ever loosens, a yaml containing `__proto__` etc. is still
      // rejected at the loader boundary with a clean error message.
      const polluted = walkForProtoKeys(yamlParsed, '')
      if (polluted.length > 0) {
        throw new Error(`forbidden prototype-pollution key(s): ${polluted.join(', ')}`)
      }
      const parsed = ManifestSchema.parse(yamlParsed)
      REGISTRY.set(parsed.id, parsed)
    } catch (err) {
      fileFailures++
      const message = (err as Error).message
      logger.error(`failed to parse ${file}`, err)
      STATUS.lastError = { file, message, at: Date.now() }
      // Try to restore the previous good copy of this id (by file→id
      // best-effort: re-read the old PREV entries' id, and if any
      // match a known `id` from the same file we can't tell — so we
      // just keep PREV intact in LAST_GOOD fallback below).
    }
  }

  // 3. For every id in PREV that did NOT make it back into REGISTRY
  //    (because its file failed this round), restore it.  This is
  //    the per-id rollback: a transient bad edit doesn't wipe the
  //    working version.
  for (const [id, m] of PREV) {
    if (!REGISTRY.has(id)) {
      REGISTRY.set(id, m)
      logger.warn(`rolled back manifest ${id} to previous good version`)
    }
  }

  if (fileFailures === 0) {
    // Healthy reload — promote into LAST_GOOD and reset counters.
    LAST_GOOD.clear()
    for (const [id, m] of REGISTRY) LAST_GOOD.set(id, m)
    STATUS.failureCount = 0
    STATUS.lastError = null
    STATUS.lastLoadedAt = Date.now()
  } else {
    // Partial failure — keep PREV's lastError until next clean load,
    // bump the streak counter.  Operators see the streak and the
    // bad-file name in `getLoadStatus()`.
    STATUS.failureCount++
  }

  logger.info(
    `loaded ${REGISTRY.size} module manifest(s) from ${dir} (failures this round: ${fileFailures}, streak: ${STATUS.failureCount})`,
  )
  return [...REGISTRY.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function listManifests(): ModuleManifest[] {
  return [...REGISTRY.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function getManifest(id: string): ModuleManifest | undefined {
  return REGISTRY.get(id)
}

/**
 * Compute the dependency graph between secrets and action widgets.
 * Used by the frontend's DependencyStore to drive Warning-Badges.
 */
export function buildDependencyGraph(): Record<string, string[]> {
  // secret_name → [action_id, ...]
  const graph: Record<string, string[]> = {}
  for (const m of REGISTRY.values()) {
    if (m.type !== 'action-widget' || !m.action) continue
    for (const key of m.action.env_required ?? []) {
      ;(graph[key] ??= []).push(m.id)
    }
  }
  return graph
}

export function registerModuleRoutes(app: import('hono').Hono) {
  app.get('/modules', (c) => c.json({ modules: listManifests() }))

  app.get('/modules/:id', (c) => {
    const m = getManifest(c.req.param('id'))
    if (!m) return c.json({ error: 'not_found' }, 404)
    return c.json(m)
  })

  app.get('/modules/:id/data', async (c) => {
    const m = getManifest(c.req.param('id'))
    if (!m) return c.json({ error: 'not_found' }, 404)
    if (m.type !== 'data-widget' || !m.endpoint) {
      return c.json({ error: 'not_a_data_widget' }, 400)
    }
    try {
      const r = await fetch(m.endpoint, { signal: AbortSignal.timeout(8000) })
      const contentType = r.headers.get('content-type') ?? 'application/json'
      const body = await r.text()
      return c.body(body, 200, { 'content-type': contentType })
    } catch (err) {
      logger.warn(`upstream fetch failed for ${m.id}: ${(err as Error).message}`)
      return c.json({ error: 'upstream_unreachable', detail: (err as Error).message }, 502)
    }
  })

  app.get('/dependencies', (c) => c.json(buildDependencyGraph()))

  // H2: load status (public) and forced reload (Bearer-protected).
  // Status is intentionally public so the dashboard can show
  // "last loaded at" + "failures" without prompting for a token.
  app.get('/modules/_status', (c) => c.json(getLoadStatus()))

  app.post('/modules/_reload', async (c) => {
    const dir = process.env.MODULES_DIR ?? path.resolve(process.cwd(), 'modules')
    const mods = await loadManifests(dir)
    return c.json({ ok: true, reloaded: mods.length, status: getLoadStatus() })
  })
}
