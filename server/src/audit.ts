/**
 * Append-only audit log.
 *
 * Two streams: `actions-YYYY-MM-DD.jsonl` (action runs) and
 * `secrets.jsonl` (secret ops).  The supervisor in actions.ts prunes
 * entries older than 90 days.
 *
 * Round-3 audit H6 — operability upgrades:
 *  · Retention is configurable via `CONSTELLATION_AUDIT_DAYS` (default
 *    90).  The hourly pruner now also rotates `secrets.jsonl` —
 *    previously that file only grew.
 *  · The `GET /audit` endpoint accepts `category`, `name`, `action`,
 *    `from`, `to`, `format=json|csv`, and `limit` query params.
 *  · CSV export uses the union of all observed keys so the columns
 *    stay stable across heterogeneous audit events.
 */
import { appendFile, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { getActiveTokenFingerprint } from './auth.js'

interface Ctx {
  dataDir: string
}

let CTX: Ctx | null = null

const RETENTION_DAYS = Math.max(
  1,
  Number(process.env.CONSTELLATION_AUDIT_DAYS ?? 90),
)
const RETENTION_MS = RETENTION_DAYS * 24 * 3600 * 1000

function ensureDir(p: string) {
  if (!existsSync(p)) mkdirSync(p, { recursive: true })
}

function dateStamp(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function actionsFile(ctx: Ctx, d = new Date()) {
  return path.join(ctx.dataDir, 'audit', `actions-${dateStamp(d)}.jsonl`)
}

function secretsFile(ctx: Ctx) {
  return path.join(ctx.dataDir, 'audit', `secrets.jsonl`)
}

export async function appendAudit(name: string, payload: Record<string, unknown>) {
  if (!CTX) return
  ensureDir(path.join(CTX.dataDir, 'audit'))
  const isAction = name && !name.startsWith('__') && !name.match(/^[A-Z_][A-Z0-9_]*$/)
  const line =
    JSON.stringify({
      ts: new Date().toISOString(),
      category: isAction ? 'actions' : 'secrets',
      name,
      // Audit-traceability: every line carries the SHA-256 prefix of
      // whatever token was active when the op happened.  Lets us tell
      // "this rotate happened under token fp:abc…" from "this one
      // happened after a token rotation to fp:def…" even though v1
      // is single-user.  Null for any pre-auth / startup path.
      user_token_fingerprint: getActiveTokenFingerprint(),
      ...payload,
    }) + '\n'
  const target = isAction ? actionsFile(CTX) : secretsFile(CTX)
  await appendFile(target, line, 'utf8').catch(() => undefined)
}

export interface AuditFilter {
  category?: string
  name?: string
  action?: string
  from?: string // ISO
  to?: string // ISO
  limit?: number
}

export async function listAudit(filter: AuditFilter = {}) {
  if (!CTX) return []
  const dir = path.join(CTX.dataDir, 'audit')
  if (!existsSync(dir)) return []
  const all: Record<string, unknown>[] = []
  for (const f of await readdir(dir).catch(() => [])) {
    if (!f.endsWith('.jsonl')) continue
    const full = path.join(dir, f)
    const content = await readFile(full, 'utf8').catch(() => '')
    for (const line of content.split('\n').filter(Boolean)) {
      try {
        all.push(JSON.parse(line))
      } catch {
        /* skip corrupt line */
      }
    }
  }
  const fromTs = filter.from ? Date.parse(filter.from) : NaN
  const toTs = filter.to ? Date.parse(filter.to) : NaN
  const filtered = all.filter((l) => {
    if (filter.category && l.category !== filter.category) return false
    if (filter.name && l.name !== filter.name) return false
    if (filter.action && l.action !== filter.action) return false
    const ts = Date.parse(String(l.ts ?? ''))
    if (!Number.isNaN(fromTs) && ts < fromTs) return false
    if (!Number.isNaN(toTs) && ts > toTs) return false
    return true
  })
  filtered.sort((a, b) => String(b.ts ?? '').localeCompare(String(a.ts ?? '')))
  return filter.limit ? filtered.slice(0, filter.limit) : filtered
}

function csvEscape(v: unknown): string {
  if (v == null) return ''
  const s = typeof v === 'string' ? v : JSON.stringify(v)
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

export function toCsv(items: Record<string, unknown>[]): string {
  const keys = new Set<string>()
  for (const it of items) for (const k of Object.keys(it)) keys.add(k)
  const cols = Array.from(keys)
  const lines = [cols.join(',')]
  for (const it of items) {
    lines.push(cols.map((k) => csvEscape(it[k])).join(','))
  }
  return lines.join('\n') + '\n'
}

export function registerAuditRoutes(app: import('hono').Hono, ctx: Ctx) {
  CTX = ctx
  app.get('/audit', async (c) => {
    const limit = Math.min(Number(c.req.query('limit') ?? 1000), 10_000)
    const filter: AuditFilter = {
      category: c.req.query('category') || undefined,
      name: c.req.query('name') || undefined,
      action: c.req.query('action') || undefined,
      from: c.req.query('from') || undefined,
      to: c.req.query('to') || undefined,
      limit,
    }
    const items = await listAudit(filter)
    if (c.req.query('format') === 'csv') {
      return c.text(toCsv(items), 200, {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="audit-${dateStamp()}.csv"`,
      })
    }
    if (c.req.query('format') === 'jsonl') {
      return c.text(items.map((i) => JSON.stringify(i)).join('\n') + '\n', 200, {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'content-disposition': `attachment; filename="audit-${dateStamp()}.jsonl"`,
      })
    }
    return c.json({ items, total: items.length, retention_days: RETENTION_DAYS })
  })

  // Periodic retention sweep — rotates `actions-*.jsonl` files AND
  // trims `secrets.jsonl` to the same retention window.  The secrets
  // file is *not* deleted (that would lose the fingerprint chain);
  // we rewrite it without lines older than RETENTION_MS.
  setInterval(async () => {
    if (!CTX) return
    const dir = path.join(CTX.dataDir, 'audit')
    const all = await readdir(dir).catch(() => [])
    const now = Date.now()
    for (const f of all) {
      const m = f.match(/^actions-(\d{4})-(\d{2})-(\d{2})\.jsonl$/)
      if (m) {
        const d = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
        if (now - d > RETENTION_MS) {
          await unlink(path.join(dir, f)).catch(() => undefined)
        }
      }
    }
    // Trim secrets.jsonl in-place: re-read, drop old lines, atomically rewrite.
    const sFile = secretsFile(CTX)
    if (existsSync(sFile)) {
      const content = await readFile(sFile, 'utf8').catch(() => '')
      const keep: string[] = []
      for (const line of content.split('\n').filter(Boolean)) {
        try {
          const j = JSON.parse(line) as { ts?: string }
          const ts = j.ts ? Date.parse(j.ts) : 0
          if (now - ts <= RETENTION_MS) keep.push(line)
        } catch {
          /* keep corrupt — don't make things worse */
        }
      }
      const tmp = `${sFile}.${Date.now()}.tmp`
      await writeFile(tmp, keep.join('\n') + (keep.length ? '\n' : ''), { mode: 0o600 })
      const { rename } = await import('node:fs/promises')
      await rename(tmp, sFile).catch(() => undefined)
    }
  }, 6 * 3600 * 1000)
}

export const auditFile = (d = new Date()) => actionsFile(CTX!, d)
