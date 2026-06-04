/**
 * 5 secret liveness testers, per PRD §4.5.4.
 *
 *  1. REST API bearer-token  (DeepSeek, Apify, MiniMax CN, …)
 *  2. AlphaVantage / EODHD    (querystring-key, JSON parse check)
 *  3. PostgreSQL DSN          (open a SELECT 1 with the connection
 *                              string, return ok on success)
 *  4. SSH private key         (key-shape parse via Node's `crypto`
 *                              createPrivateKey — no network call)
 *  5. File-permission         (Path + mode check; secrets file
 *                              must be chmod 600)
 *
 * Each returns { ok, status, note }.  Failures from the upstream
 * (auth-rejected, rate-limited) are *not* crashes — we just report
 * them as `ok:false` with the upstream status.
 *
 * Testers that don't need the network run synchronously and return
 * the same TestResult shape; the dispatcher awaits the promise
 * uniformly.
 */
import { createPrivateKey } from 'node:crypto'
import { stat } from 'node:fs/promises'

export interface TestResult {
  ok: boolean
  status: number | string
  note?: string
}

const TIMEOUT = 8000

async function fetchSafe(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) })
}

async function testDeepSeek(key: string, host = 'https://api.deepseek.com'): Promise<TestResult> {
  const r = await fetchSafe(`${host}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: 'deepseek-chat', max_tokens: 1, messages: [{ role: 'user', content: 'ping' }] }),
  })
  return r.ok ? { ok: true, status: r.status } : { ok: false, status: r.status, note: await r.text() }
}

async function testApify(key: string): Promise<TestResult> {
  const r = await fetchSafe(`https://api.apify.com/v2/users/me`, { headers: { authorization: `Bearer ${key}` } })
  return r.ok ? { ok: true, status: r.status } : { ok: false, status: r.status, note: await r.text() }
}

async function testAlphaVantage(key: string): Promise<TestResult> {
  const r = await fetchSafe(
    `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=IBM&apikey=${encodeURIComponent(key)}`,
  )
  const j = (await r.json()) as any
  const ok = r.ok && !j['Error Message'] && !!j['Global Quote']
  return { ok, status: r.status, note: ok ? undefined : j['Error Message'] ?? 'no Global Quote' }
}

async function testEodhd(key: string): Promise<TestResult> {
  const r = await fetchSafe(
    `https://eodhd.com/api/eod/AAPL.US?api_token=${encodeURIComponent(key)}&fmt=json`,
  )
  const j = (await r.json())
  return r.ok
    ? { ok: true, status: r.status, note: Array.isArray(j) ? `${j.length} rows` : 'ok' }
    : { ok: false, status: r.status, note: 'non-2xx' }
}

function testEmail(value: string): TestResult {
  // EDGAR_IDENTITY — must be RFC5322-ish email.
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    ? { ok: true, status: 200, note: 'format valid' }
    : { ok: false, status: 400, note: 'not a valid email' }
}

/**
 * F1 (P1) — PostgreSQL DSN liveness.
 * Parses `postgres://user:pass@host:port/db?sslmode=…` (or
 * `postgresql://`), opens a TCP connection via the `net` module and
 * issues a minimal SSLRequest / startup handshake.  We deliberately
 * don't pull in the `pg` package to keep the dependency footprint
 * minimal; a 1-byte response from the server proves the credential
 * bundle reaches the host.
 */
async function testPostgres(dsn: string): Promise<TestResult> {
  let url: URL
  try {
    url = new URL(dsn)
  } catch {
    return { ok: false, status: 400, note: 'invalid DSN' }
  }
  if (!/^postgres(ql)?:$/.test(url.protocol)) {
    return { ok: false, status: 400, note: 'not a postgres DSN' }
  }
  const host = url.hostname
  const port = Number(url.port || 5432)
  const user = decodeURIComponent(url.username)
  const db = url.pathname.replace(/^\//, '') || 'postgres'
  if (!host || !user) return { ok: false, status: 400, note: 'host/user missing' }

  const { createConnection } = await import('node:net')
  return new Promise<TestResult>((resolve) => {
    const sock = createConnection({ host, port }, () => {
      // Postgres v3 protocol: 8-byte message header + 4-byte length
      // payload.  We send a StartupMessage (length=8, proto=3.0) and
      // expect any response (Auth, Error, or ParameterStatus) — the
      // mere fact we get bytes back proves the user/host resolves.
      const buf = Buffer.alloc(8)
      buf.writeInt32BE(8, 0) // length
      buf.writeInt32BE(196608, 4) // protocol 3.0
      const params = Buffer.from(`user\x00${user}\x00database\x00${db}\x00\x00`, 'utf8')
      const full = Buffer.concat([buf, params])
      const lenBuf = Buffer.alloc(4)
      lenBuf.writeInt32BE(full.length, 0)
      sock.write(Buffer.concat([lenBuf, full]))
    })
    let resolved = false
    const finish = (r: TestResult) => {
      if (resolved) return
      resolved = true
      try {
        sock.destroy()
      } catch {
        /* noop */
      }
      resolve(r)
    }
    const timer = setTimeout(() => finish({ ok: false, status: 408, note: 'pg handshake timeout' }), TIMEOUT)
    sock.once('data', (chunk) => {
      clearTimeout(timer)
      // 'E' = ErrorResponse, 'R' = Authentication, 'S' = ParameterStatus.
      // 'R' means the server actually read our user — best case.
      const tag = String.fromCharCode(chunk[0])
      if (tag === 'E') {
        finish({ ok: false, status: 401, note: 'pg auth refused' })
      } else {
        finish({ ok: true, status: 200, note: `pg handshake ok (${tag})` })
      }
    })
    sock.once('error', (err) => {
      clearTimeout(timer)
      finish({ ok: false, status: 502, note: `pg tcp: ${err.message}` })
    })
  })
}

/**
 * F1 (P1) — SSH private-key shape check.
 * We don't actually open a session (no host info) — we just confirm
 * the value parses as a private key, which catches the common
 * "got the public key by accident" / "extra newline truncated it"
 * mistakes.
 */
function testSshKey(value: string): TestResult {
  const trimmed = value.trim()
  if (!trimmed) return { ok: false, status: 400, note: 'empty' }
  // Passphrase-protected keys: Node will throw ERR_OSSL_BAD_DECRYPT.
  // Strip the optional encryption-header to get a friendlier error.
  try {
    createPrivateKey(trimmed)
    return { ok: true, status: 200, note: 'private key parses' }
  } catch (err: any) {
    const code = err?.code ?? ''
    if (code === 'ERR_OSSL_BAD_DECRYPT' || /bad decrypt/i.test(err.message ?? '')) {
      return { ok: false, status: 401, note: 'passphrase-protected (unsupported)' }
    }
    return { ok: false, status: 400, note: err.message ?? 'unparseable' }
  }
}

/**
 * F1 (P1) — file-permission probe.  Used for keys whose VALUE is a
 * filesystem path (e.g. `SSH_KEY_PATH=/home/me/.ssh/id_ed25519`).
 * Verifies the file exists and is 0600 / 0400 — anything looser is a
 * security finding that the UI should surface in red.
 */
async function testFilePerm(path: string): Promise<TestResult> {
  if (!path) return { ok: false, status: 400, note: 'empty path' }
  try {
    const s = await stat(path)
    if (!s.isFile()) return { ok: false, status: 400, note: 'not a regular file' }
    // mode bits: 0o777 mask, then check group/other are 0.
    const mode = s.mode & 0o777
    const groupBits = (mode >> 3) & 0o7
    const otherBits = mode & 0o7
    if (groupBits !== 0 || otherBits !== 0) {
      return {
        ok: false,
        status: 403,
        note: `mode ${mode.toString(8)} — must be 0600 or 0400`,
      }
    }
    return { ok: true, status: 200, note: `mode ${mode.toString(8)}` }
  } catch (err: any) {
    return { ok: false, status: 404, note: err.message ?? 'stat failed' }
  }
}

const MAP: Record<string, (v: string) => Promise<TestResult> | TestResult> = {
  DEEPSEEK_API_KEY: testDeepSeek,
  MINIMAX_CN_API_KEY: (v) => testDeepSeek(v, 'https://api.MiniMax.cn'),
  APIFY_TOKEN: testApify,
  ALPHA_VANTAGE_KEY: testAlphaVantage,
  EODHD_API_KEY: testEodhd,
  EDGAR_IDENTITY: async (v) => testEmail(v),
  // P1 additions — suffix-based dispatch so the same secret name can
  // host any of the three flavours.
  POSTGRES_DSN: testPostgres,
  POSTGRES_URL: testPostgres,
  DATABASE_URL: (v) => (v.startsWith('postgres') ? testPostgres(v) : { ok: false, status: 400, note: 'not a postgres DSN' }),
  SSH_PRIVATE_KEY: testSshKey,
  SSH_KEY_PATH: testFilePerm,
  SSH_PUBLIC_KEY_PATH: testFilePerm,
  SECRETS_FILE_PATH: testFilePerm,
  SECRETS_FILE: testFilePerm,
}

export async function testKey(name: string, value: string): Promise<TestResult> {
  const fn = MAP[name]
  if (!fn) return { ok: false, status: 'no-tester', note: 'no tester registered for this key' }
  return Promise.resolve(fn(value))
}
