/**
 * Append-only audit log.
 *
 * Two streams: `actions-YYYY-MM-DD.jsonl` (action runs) and
 * `secrets.jsonl` (secret ops).  The supervisor in actions.ts prunes
 * entries older than 90 days.
 */
import { appendFile, readFile, readdir, stat, unlink } from 'node:fs/promises'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { getActiveTokenFingerprint } from './auth.js'

interface Ctx {
  dataDir: string
}

let CTX: Ctx | null = null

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

export async function listAudit(limit = 100) {
  if (!CTX) return []
  const dir = path.join(CTX.dataDir, 'audit')
  if (!existsSync(dir)) return []
  const all: any[] = []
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
  return all.sort((a, b) => (b.ts ?? '').localeCompare(a.ts ?? '')).slice(0, limit)
}

export function registerAuditRoutes(app: import('hono').Hono, ctx: Ctx) {
  CTX = ctx
  app.get('/audit', async (c) => {
    const limit = Number(c.req.query('limit') ?? 100)
    return c.json({ items: await listAudit(limit) })
  })

  // Periodic 90-day rollover.
  setInterval(async () => {
    if (!CTX) return
    const dir = path.join(CTX.dataDir, 'audit')
    const all = await readdir(dir).catch(() => [])
    for (const f of all) {
      const m = f.match(/^actions-(\d{4})-(\d{2})-(\d{2})\.jsonl$/)
      if (!m) continue
      const d = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
      if (Date.now() - d > 90 * 24 * 3600 * 1000) {
        await stat(path.join(dir, f))
        await unlink(path.join(dir, f)).catch(() => undefined)
      }
    }
  }, 6 * 3600 * 1000)
}

export const auditFile = (d = new Date()) => actionsFile(CTX!, d)
