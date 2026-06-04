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

export type ModuleManifest = z.infer<typeof ManifestSchema>
export type ActionConfigT = z.infer<typeof ActionConfig>

/** Convert "60s" / "5m" / "2h" → milliseconds. */
export function parseRefresh(r: string): number {
  const m = r.match(/^(\d+)(s|m|h)$/)
  if (!m) return 60_000
  const n = Number(m[1])
  return m[2] === 's' ? n * 1000 : m[2] === 'm' ? n * 60_000 : n * 3_600_000
}
