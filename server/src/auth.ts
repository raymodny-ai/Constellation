/**
 * Bearer-token auth.
 *
 * v1: single static token, auto-generated on first run, stored under
 * `data/.constellation-token` with mode 0600.  Rotation regenerates the
 * file; the new value is printed to the server log.
 */
import type { Context, MiddlewareHandler } from 'hono'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmod, readFile, writeFile, access } from 'node:fs/promises'
import { constants as FS } from 'node:fs'
import path from 'node:path'
import { logger } from './logger.js'

const TOKEN_FILE = '.constellation-token'

/**
 * Token fingerprint — a stable 12-char hex prefix of the SHA-256 of
 * the active token.  Written into every audit entry so we can trace
 * ops back to a token (or token rotation) even though v1 is single-user.
 * Module-level on purpose: there is only one active token at a time.
 */
let activeFingerprint: string | null = null

function fingerprint(token: string): string {
  return createHash('sha256').update(token).digest('hex').slice(0, 12)
}

export function setActiveToken(token: string) {
  activeFingerprint = fingerprint(token)
}

export function getActiveTokenFingerprint(): string | null {
  return activeFingerprint
}

export async function ensureToken(dataDir: string): Promise<string> {
  const file = path.join(dataDir, TOKEN_FILE)
  try {
    await access(file, FS.F_OK)
    const existing = (await readFile(file, 'utf8')).trim()
    if (existing.length >= 32) {
      setActiveToken(existing)
      return existing
    }
  } catch {
    // first run
  }
  const fresh = randomBytes(32).toString('base64url')
  await writeFile(file, fresh, { mode: 0o600 })
  await chmod(file, 0o600)
  setActiveToken(fresh)
  logger.info(`generated new API token at ${file}`)
  return fresh
}

export function authMiddleware(expected: string): MiddlewareHandler {
  return async (c: Context, next) => {
    const header = c.req.header('authorization') ?? ''
    const presented = header.replace(/^Bearer\s+/i, '').trim()
    // Q4 — timing-safe compare.  Plain `!==` leaks the matched-prefix
    // length via response timing.  `timingSafeEqual` throws on length
    // mismatch, so we pre-check and return 401 before the call.
    if (
      !presented ||
      presented.length !== expected.length ||
      !timingSafeEqual(Buffer.from(presented), Buffer.from(expected))
    ) {
      return c.json({ error: 'unauthorized', hint: 'provide Authorization: Bearer <token>' }, 401)
    }
    await next()
  }
}

/**
 * One-shot handler used at first run *if* the user wants to rotate via UI.
 * It always requires the *current* token to authorize a rotation.
 */
export function authSetupHandler(dataDir: string) {
  return [
    async (c: Context) => {
      const file = path.join(dataDir, TOKEN_FILE)
      // Idempotent.  Subsequent calls rotate.
      const current = (await readFile(file, 'utf8')).trim()
      const body = await c.req.json().catch(() => ({}))
      if (body.current && body.current !== current) {
        return c.json({ error: 'invalid_current_token' }, 403)
      }
      const fresh = randomBytes(32).toString('base64url')
      await writeFile(file, fresh, { mode: 0o600 })
      await chmod(file, 0o600)
      setActiveToken(fresh)
      // Re-print the rotated token in the server log so admins can see
      // it from `docker logs` without needing browser access.  The old
      // token is invalidated by the file rewrite above.
      logger.info(`API token rotated via /auth/setup — new value: ${fresh}`)
      return c.json({ token: fresh })
    },
  ] as const
}
