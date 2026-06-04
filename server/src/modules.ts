/**
 * Module manifest loader.
 *
 * YAML files in `modules/` are validated at boot with Zod (schema in
 * `manifest-schema.ts`) and cached in memory.  File-watcher reloads
 * the whole set on change.
 *
 * This module is the *only* place the system consults external config
 * for what to show / run.  It deliberately never executes anything from
 * a manifest — actions are dispatched through `actions.ts`.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { load as yamlLoad } from 'js-yaml'
import { ManifestSchema, type ModuleManifest } from './manifest-schema.js'
import { logger } from './logger.js'

const REGISTRY: Map<string, ModuleManifest> = new Map()

export async function loadManifests(dir: string): Promise<ModuleManifest[]> {
  REGISTRY.clear()
  let entries: string[] = []
  try {
    entries = await readdir(dir)
  } catch {
    return []
  }
  for (const file of entries) {
    if (!/\.ya?ml$/i.test(file)) continue
    const full = path.join(dir, file)
    const s = await stat(full)
    if (!s.isFile()) continue
    try {
      const raw = await readFile(full, 'utf8')
      const parsed = ManifestSchema.parse(yamlLoad(raw))
      REGISTRY.set(parsed.id, parsed)
    } catch (err) {
      logger.error(`failed to parse ${file}`, err)
    }
  }
  logger.info(`loaded ${REGISTRY.size} module manifest(s) from ${dir}`)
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
}
