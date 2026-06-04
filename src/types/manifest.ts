/**
 * Manifest types — mirror `server/src/manifest-schema.ts` so the front-
 * end can validate locally.  Kept in sync by hand for v1 (we don't
 * auto-share types between Hono and Vite yet).
 */
export type ModuleType = 'data-widget' | 'iframe' | 'action-widget'
export type ModuleCategory = 'trading' | 'news' | 'risk' | 'system' | 'misc'

export interface Size {
  w: number
  h: number
}

export interface ActionConfig {
  command: string[]
  working_dir: string
  timeout: number
  env_required: string[]
  confirm: boolean
  audit_level: 'full' | 'exit_only'
  show_recent_runs: number
}

export interface ModuleManifest {
  id: string
  name: string
  version: string
  type: ModuleType
  category: ModuleCategory
  icon: string
  endpoint?: string
  refresh: string
  permissions: string[]
  defaultSize: Size
  config?: Record<string, unknown>
  // H4 — resource-limit declarations (mirror manifest-schema.ts)
  network_access: 'offline' | 'lan' | 'internet'
  fs_sandbox: 'none' | 'module_dir' | 'data_dir'
  action?: ActionConfig
}

export type RunState = 'PENDING' | 'RUNNING' | 'EXITED' | 'TIMEOUT' | 'FAILED'

export interface RunRecord {
  run_id: string
  action_id: string
  started_at: number
  ended_at?: number
  state: RunState
  exit_code?: number
  duration_ms?: number
  stdout_sha256?: string
  stderr_sha256?: string
  error?: string
}

export interface SecretItem {
  name: string
  fingerprint: string
  sha256_short: string
  length: number
}

export interface SecretBackup {
  name: string
  ts: number
  size: number
}

export interface HealthResponse {
  ok: boolean
  overall: 'ok' | 'degraded' | 'down'
  modules: { id: string; ok: boolean; status: number; error?: string }[]
  ms: number
  ts: string
}
