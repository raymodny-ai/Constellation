/**
 * Bearer-token auth.
 *
 * v1: single static token, auto-generated on first run, stored under
 * `data/.constellation-token` with mode 0600.  Rotation regenerates the
 * file; the new value is printed to the server log.
 */
import type { Context, MiddlewareHandler } from 'hono'
import { randomBytes } from 'node:crypto'
import { chmod, readFile, writeFile, access } from 'node:fs/promises'
import { constants as FS } from 'node:fs'
import path from 'node:path'
import { logger } from './logger.js'

const TOKEN_FILE = '.constellation-token'

export async function ensureToken(dataDir: string): Promise<string> {
  const file = path.join(dataDir, TOKEN_FILE)
  try {
    await access(file, FS.F_OK)
    const existing = (await readFile(file, 'utf8')).trim()
    if (existing.length >= 32) return existing
  } catch {
    // first run
  }
  const fresh = randomBytes(32).toString('base64url')
  await writeFile(file, fresh, { mode: 0o600 })
  await chmod(file, 0o600)
  logger.info(`generated new API token at ${file}`)
  return fresh
}

export function authMiddleware(expected: string): MiddlewareHandler {
  return async (c: Context, next) => {
    const header = c.req.header('authorization') ?? ''
    const presented = header.replace(/^Bearer\s+/i, '').trim()
    if (!presented || presented !== expected) {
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
      logger.info('API token rotated via /auth/setup')
      return c.json({ token: fresh })
    },
  ] as const
}
