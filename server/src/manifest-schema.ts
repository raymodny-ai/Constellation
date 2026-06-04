/**
 * Manifest Zod schema — mirrors PRD §12.1 plus a few pragmatic
 * additions.
 *
 * Note: refine()s at the bottom catch the cross-field rules (only
 * `action-widget` may have an `action`; only `data-widget` may have
 * `endpoint`).
 *
 * Round-3 audit H4 — resource-limit declarations (no OS enforcement
 * at the v1.0.0 level; these are advisory fields surfaced in the UI
 * and in the audit log so operators can see what a manifest claims
 * to need):
 *   · `network_access` — "offline" | "lan" | "internet"
 *   · `fs_sandbox`     — "none" | "module_dir" | "data_dir"
 * See docs/MANIFEST.md for rationale.
 */
import { z } from 'zod'

const Size = z.object({
  w: z.number().int().min(1).max(12),
  h: z.number().int().min(1).max(8),
})

const ActionConfig = z.object({
  command: z.array(z.string().min(1)).min(1).max(20),
  working_dir: z.string().min(1),
  timeout: z.number().int().min(1).max(3600).default(300),
  env_required: z.array(z.string().regex(/^[A-Z_][A-Z0-9_]*$/)).default([]),
  confirm: z.boolean().default(true),
  audit_level: z.enum(['full', 'exit_only']).default('exit_only'),
  show_recent_runs: z.number().int().min(0).max(20).default(5),
})

export const ManifestSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    name: z.string().min(1).max(40),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    type: z.enum(['data-widget', 'iframe', 'action-widget']),
    category: z.enum(['trading', 'news', 'risk', 'system', 'misc']),
    icon: z.string().min(1).max(8).default('📦'),
    endpoint: z.string().url().optional(),
    refresh: z
      .string()
      .regex(/^\d+(s|m|h)$/)
      .default('60s'),
    permissions: z.array(z.string()).default([]),
    defaultSize: Size,
    config: z.record(z.any()).default({}),
    // H4 — resource-limit declarations.  Defaults are deliberately
    // permissive ("lan" + "module_dir") so existing manifests keep
    // loading unchanged; new manifests are encouraged to opt down.
    network_access: z.enum(['offline', 'lan', 'internet']).default('lan'),
    fs_sandbox: z.enum(['none', 'module_dir', 'data_dir']).default('module_dir'),
    action: ActionConfig.optional(),
  })
  .superRefine((m, ctx) => {
    if (m.type === 'action-widget' && !m.action) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['action'],
        message: 'action field is required for action-widget',
      })
    }
    if (m.type !== 'action-widget' && m.action) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['action'],
        message: 'action field is only allowed for action-widget',
      })
    }
    if (m.type === 'data-widget' && !m.endpoint) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endpoint'],
        message: 'data-widget must define an endpoint',
      })
    }
    if (m.type === 'iframe' && !m.endpoint) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endpoint'],
        message: 'iframe must define an endpoint',
      })
    }
  })
  // Round-4 audit S6 — refuse any field named `__proto__` / `constructor`
  // / `prototype` at any depth.  YAML parses these as plain string keys,
  // but they have special meaning in JS; an attacker who can drop a
  // crafted yaml into `modules/` could otherwise pollute `Object.prototype`
  // and taint every later parse.  We run BEFORE the `config: z.record(z.any())`
  // accepts the payload, so the rejected manifest never lands in the
  // loader's hot path.
  .superRefine((m, ctx) => {
    walkForProtoKeys(m, '', ctx)
  })

/**
 * Recursively walk `obj` and emit a Zod issue for every property key
 * that matches a prototype-pollution blacklist.  `path` is the dotted
 * path from the root, used only for the issue label.
 *
 * Exported so the loader (`server/src/modules.ts`) can run the same
 * pre-flight check *before* `ManifestSchema.parse` — belt and suspenders
 * against a Zod `.passthrough()` slipping through in the future.
 */
const PROTO_BLACKLIST = new Set(['__proto__', 'constructor', 'prototype'])

export function walkForProtoKeys(
  obj: unknown,
  path: string,
  ctx?: z.RefinementCtx,
): string[] {
  const found: string[] = []
  if (obj === null || typeof obj !== 'object') return found
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const childPath = `${path}[${i}]`
      const child = walkForProtoKeys(obj[i], childPath, ctx)
      found.push(...child)
    }
    return found
  }
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (PROTO_BLACKLIST.has(key)) {
      const label = path ? `${path}.${key}` : key
      found.push(label)
      if (ctx) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['manifest', ...label.split('.')],
          message: `forbidden key "${key}" (prototype-pollution guard)`,
        })
      }
    }
    // Recurse into the value, but skip the actual `__proto__` accessor
    // so we don't traverse into `Object.prototype` itself.
    if (!PROTO_BLACKLIST.has(key)) {
      const childPath = path ? `${path}.${key}` : key
      const child = walkForProtoKeys(
        (obj as Record<string, unknown>)[key],
        childPath,
        ctx,
      )
      found.push(...child)
    }
  }
  return found
}

export type ModuleManifest = z.infer<typeof ManifestSchema>
export type ActionConfigT = z.infer<typeof ActionConfig>

/** Convert "60s" / "5m" / "2h" → milliseconds. */
export function parseRefresh(r: string): number {
  const m = r.match(/^(\d+)(s|m|h)$/)
  if (!m) return 60_000
  const n = Number(m[1])
  return m[2] === 's' ? n * 1000 : m[2] === 'm' ? n * 60_000 : n * 3_600_000
}
