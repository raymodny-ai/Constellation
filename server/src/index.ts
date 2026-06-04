/**
 * Constellation — application bootstrap.
 *
 * Wires together Hono, the static dist/ hosting, and the long-lived
 * Action state machine.  Kept intentionally small; everything else lives
 * in dedicated modules.
 */
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { readFile, mkdir, stat } from 'node:fs/promises'
import { existsSync, watch } from 'node:fs'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { authMiddleware, ensureToken } from './auth.js'
import { registerModuleRoutes, loadManifests } from './modules.js'
import {
  registerActionRoutes,
  startActionSupervisor,
  stopActionSupervisor,
  closeAllStreams,
  killAllChildren,
} from './actions.js'
import { registerSecretRoutes } from './secrets.js'
import { registerAuditRoutes } from './audit.js'
import { registerHealthRoute, startHealthProbe, stopHealthProbe } from './health.js'
import { renderMetrics } from './metrics.js'
import { registerOpenApiRoute } from './openapi.js'
import { logger, withRequestContext, configureLogFile } from './logger.js'
import { securityHeaders } from './security-headers.js'
import { limiter } from './rate-limit.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const PORT = Number(process.env.CONSTELLATION_PORT ?? 8521)
const DATA_DIR = process.env.CONSTELLATION_DATA_DIR ?? path.resolve(process.cwd(), 'data')
const SECRETS_FILE = process.env.SECRETS_FILE ?? path.resolve(process.cwd(), '.env.secrets')
const MODULES_DIR = process.env.MODULES_DIR ?? path.resolve(process.cwd(), 'modules')
const DIST_DIR = path.resolve(__dirname, '../dist')

function debounce<T extends (...args: any[]) => unknown>(fn: T, ms: number): T {
  let h: NodeJS.Timeout | undefined
  return ((...args: Parameters<T>) => {
    if (h) clearTimeout(h)
    h = setTimeout(() => fn(...args), ms)
  }) as T
}

await mkdir(DATA_DIR, { recursive: true })
await mkdir(path.join(DATA_DIR, 'audit'), { recursive: true })
await mkdir(path.join(DATA_DIR, 'module-cache'), { recursive: true })
configureLogFile(DATA_DIR)

const token = await ensureToken(DATA_DIR)
logger.banner(token, {
  port: PORT,
  dataDir: DATA_DIR,
  secretsFile: SECRETS_FILE,
  modulesDir: MODULES_DIR,
})

const app = new Hono()

// F2 (P1) — CORS with Local Network Access opt-in.
//
// The PWA is served from a different origin (e.g. Capacitor, Tauri,
// or a separately-hosted LAN-only deployment).  The
// `Access-Control-Allow-Private-Network: true` response header is
// the *server-side* half of the LNA dance — without it Chromium 138+
// blocks the preflight on private addresses (RFC/WICG/local-network-access).
//
// Origins are taken from `CORS_ORIGINS` (comma-separated) or default
// to the Vite dev server.  `Authorization` must be allowed so the
// Bearer-token auth survives CORS.
const CORS_ORIGINS = (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

app.use('*', async (c, next) => {
  const origin = c.req.header('origin') ?? ''
  if (origin && CORS_ORIGINS.includes(origin)) {
    c.res.headers.set('access-control-allow-origin', origin)
    c.res.headers.set('vary', 'Origin')
    c.res.headers.set('access-control-allow-credentials', 'true')
    // LNA — the whole point of F2.  Required when the *requester* is
    // on a public address and the *target* is RFC1918.
    c.res.headers.set('access-control-allow-private-network', 'true')
    const reqHeaders = c.req.header('access-control-request-headers')
    c.res.headers.set(
      'access-control-allow-headers',
      reqHeaders ?? 'authorization, content-type, accept',
    )
    const reqMethod = c.req.header('access-control-request-method')
    c.res.headers.set(
      'access-control-allow-methods',
      reqMethod ?? 'GET, POST, PUT, DELETE, OPTIONS',
    )
    c.res.headers.set('access-control-max-age', '600')
  }
  if (c.req.method === 'OPTIONS') {
    return c.body(null, 204)
  }
  await next()
})

app.use('*', async (c, next) => {
  // Slim request log; never log tokens.
  const start = Date.now()
  await next()
  const ms = Date.now() - start
  logger.info(`${c.req.method} ${c.req.path} → ${c.res.status} (${ms}ms)`)
})

// H1 — per-request ID for log correlation.  Accept an inbound
// x-request-id if it matches a safe charset, otherwise mint a UUID.
app.use('*', async (c, next) => {
  const inbound = c.req.header('x-request-id')
  const requestId =
    inbound && /^[\w.-]{1,128}$/.test(inbound) ? inbound : randomUUID()
  c.res.headers.set('x-request-id', requestId)
  await withRequestContext({ request_id: requestId }, () => next())
})

// S1 — security response headers (CSP, X-Frame-Options, etc.).
// Sits after request-id so the header-stamping runs on every response
// (public + authed + SSE), and before the public route group so the
// `/api/v1/health` 200s and the `/api/v1/_self/restart` 204s all carry
// the headers too.
app.use('*', securityHeaders())

// Public routes — must NOT require auth.
// Each public route is wrapped with `limiter('public')` (60/min/IP).
// The loopback-only `/_self/restart` is intentionally NOT limited:
// it is an operational escape hatch and a 429 during an incident is
// worse than the DoS-protective value of throttling it.
app.get('/api/v1/health', limiter('public'), ...(await registerHealthRoute({ modulesDir: MODULES_DIR })))
// Prometheus-compatible scrape endpoint.  Bearer-protected since
// round-4 (S4): the previous design relied on LAN-only as the trust
// boundary, but exposing internal counters to every device on the
// network is unnecessary.  Operators who run a Prometheus sidecar
// just add the Bearer to prometheus.yml (see docs/TROUBLESHOOTING.md).
app.get(
  '/api/v1/metrics',
  limiter('public'),
  authMiddleware(token),
  (c) => c.text(renderMetrics(), 200, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' }),
)
app.post(
  '/api/v1/auth/setup',
  limiter('public'),
  ...(await import('./auth.js').then((m) => m.authSetupHandler(DATA_DIR))),
)

// H5 — restart-self API.  Loopback-only on purpose: this is an
// operational escape hatch for the CLI / system tray, not an
// authenticated management endpoint.
app.post('/api/v1/_self/restart', (c) => {
  const remote = c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
  // c.req.raw is the Node IncomingMessage on @hono/node-server.
  const raw = c.req.raw as unknown as { socket?: { remoteAddress?: string } }
  const socketAddr = raw.socket?.remoteAddress ?? ''
  const isLoopback =
    socketAddr === '127.0.0.1' ||
    socketAddr === '::1' ||
    socketAddr === '::ffff:127.0.0.1' ||
    remote === '127.0.0.1' ||
    remote === '::1'
  if (!isLoopback) {
    return c.json({ error: 'loopback_only' }, 403)
  }
  logger.warn('restart_self_requested')
  setTimeout(() => process.exit(0), 100)
  return c.json({ ok: true, message: 'restarting' })
})

// A4 — OpenAPI 3.0 spec + Scalar docs UI.  Public, no auth: the spec
// itself is not sensitive, and operators want to curl the JSON /
// open the HTML docs without pasting a Bearer token first.
registerOpenApiRoute(app)

// Authenticated routes
// S3 — the authed sub-app gets a 600/min/token bucket (per token
// SHA-256 prefix).  The two sensitive routes (`/actions/:id/run`
// and `/secrets/:name/rotate`) get an additional 10/min/token
// layer applied inside their register*Routes functions.
const api = new Hono()
api.use('*', authMiddleware(token))
api.use('*', limiter('authed'))
registerModuleRoutes(api)
registerActionRoutes(api)
registerSecretRoutes(api, { dataDir: DATA_DIR, secretsFile: SECRETS_FILE })
registerAuditRoutes(api, { dataDir: DATA_DIR })
app.route('/api/v1', api)

// Static (built Vite output) + SPA fallback.
if (existsSync(DIST_DIR)) {
  app.use('/*', serveStatic({ root: path.relative(process.cwd(), DIST_DIR) }))
  app.get('*', async (c) => {
    const indexPath = path.join(DIST_DIR, 'index.html')
    if (existsSync(indexPath)) {
      const body = await readFile(indexPath)
      return c.html(body.toString())
    }
    return c.text('Constellation backend up; build the frontend with `pnpm build` to serve the UI.', 200)
  })
} else {
  app.get('/', (c) =>
    c.text('Constellation backend up. Run `pnpm dev:web` in another terminal for the UI.', 200),
  )
}

// Initial manifest scan + watch.
await loadManifests(MODULES_DIR).catch((err) => logger.error('manifest load failed', err))
// A5 — capture the watcher handle so the shutdown orchestrator can
// detach the recursive fs.handle and stop the EBADF-from-editor
// reload loop mid-drain.
let modulesWatcher: ReturnType<typeof watch> | undefined
if (existsSync(MODULES_DIR)) {
  // Recursive so adding a new subdir (e.g. modules/legacy/) also
  // fires a reload.  We swallow the EBADF / EPERM that some editors
  // trigger with their atomic-save dance — the next legitimate
  // change will re-load.
  modulesWatcher = watch(
    MODULES_DIR,
    { recursive: true },
    debounce(() => {
      logger.info('modules/ changed, reloading manifests')
      loadManifests(MODULES_DIR).catch((err) => logger.error('manifest reload failed', err))
    }, 250),
  )
  modulesWatcher.on('error', (err) => logger.warn(`modules watch error: ${err.message}`))
}

startActionSupervisor()
// H5 — 30s periodic health probe (caches results for /api/v1/health).
// A5 — capture the stop fn so the shutdown orchestrator can detach it.
const stopHealth = startHealthProbe()

const server = serve({ port: PORT, fetch: app.fetch }, (info) => {
  logger.info(`Constellation listening on http://localhost:${info.port}`)
})

/**
 * A5 — graceful shutdown orchestrator.
 *
 * Order matters here:
 *  1. Flip idempotency guard so a second SIGTERM doesn't re-enter.
 *  2. Install a 15s hard-kill fallback (`unref()`'d so it doesn't
 *     itself prevent process exit) — protects against hung children
 *     blocking forever.
 *  3. Detach the long-lived loops (health probe, action supervisor,
 *     manifest watcher) so they don't fire a new event mid-drain.
 *  4. `closeAllStreams()` marks every live run aborted, pushes a
 *     final `event: meta` SSE marker to subscribers, and clears
 *     them so the EventSource closes cleanly.
 *  5. `server.close()` drains in-flight HTTP requests (10s budget).
 *  6. `killAllChildren(3_000)` SIGTERMs every tracked child process,
 *     waits 3s, then SIGKILLs the still-alive ones via the existing
 *     `killTree()` helper.
 *  7. `process.exit(0)` — only on the happy path.
 */
async function shutdown(sig: string) {
  // (1) Idempotency guard.
  const g = globalThis as unknown as { __shuttingDown?: boolean }
  if (g.__shuttingDown) return
  g.__shuttingDown = true

  logger.info(`received ${sig}, draining…`)

  // (2) 15s hard-kill fallback.
  const hardKill = setTimeout(() => {
    logger.error('shutdown exceeded 15s, hard-exit(1)')
    process.exit(1)
  }, 15_000)
  hardKill.unref()

  try {
    // (3) Detach long-lived loops.
    stopHealth()
    stopActionSupervisor()
    modulesWatcher?.close()

    // (4) Abort live SSE streams and mark runs as FAILED/shutdown.
    closeAllStreams()

    // (5) Stop accepting new connections; drain in-flight requests
    //     with a 10s budget so an upload can't block forever.
    await Promise.race([
      new Promise<void>((resolve) => server.close(() => resolve())),
      new Promise<void>((resolve) => setTimeout(resolve, 10_000)),
    ])

    // (6) Reap any remaining children (action runs).
    const killed = await killAllChildren(3_000)
    if (killed > 0) logger.info(`reaped ${killed} child process(es)`)

    logger.info('shutdown complete')
    process.exit(0)
  } catch (err) {
    logger.error(`shutdown error: ${(err as Error).message}`)
    process.exit(1)
  }
}
process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))

// Fail loud if secrets file disappeared — that breaks the whole trust model.
stat(SECRETS_FILE).catch(() => {
  logger.warn(
    `secrets file not found at ${SECRETS_FILE} — Secrets panel will report all keys as 'missing'.`,
  )
})
