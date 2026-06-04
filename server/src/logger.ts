/**
 * Constellation structured logger.
 *
 * Outputs JSON to stdout (for `docker logs`/Promtail/etc.) AND a
 * rolling file under `${CONSTELLATION_DATA_DIR}/logs/constellation.log`.
 * Level is selected via `LOG_LEVEL` env (`debug` | `info` | `warn`
 * | `error`, default `info`).
 *
 *   logger.info('message')                    // ambient request_id (if any)
 *   logger.warn({ foo: 1 }, 'something off')  // structured fields
 *   logger.error(err, 'failed to do X')      // err.stack auto-attached
 *   logger.banner(token, ctx)                // unchanged: human-only banner
 *
 * Per-request correlation: the request_id middleware in index.ts
 * calls `withRequestContext({ request_id })` to seed the ALS so every
 * log line emitted from a request handler (or its descendants) is
 * automatically tagged without each call site having to plumb the id.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { appendFile, mkdir, rename, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

type Level = 'debug' | 'info' | 'warn' | 'error'
const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }

const ACTIVE_LEVEL: number = (() => {
  const env = (process.env.LOG_LEVEL ?? 'info').toLowerCase() as Level
  return LEVELS[env] ?? LEVELS.info
})()

interface LogFields {
  [k: string]: unknown
}

const als = new AsyncLocalStorage<LogFields>()

/** Seed per-request context.  Use at the top of the request middleware. */
export function withRequestContext<T>(ctx: LogFields, fn: () => T): T {
  return als.run({ ...(als.getStore() ?? {}), ...ctx }, fn)
}

export function getRequestContext(): LogFields {
  return als.getStore() ?? {}
}

const TOKEN_REGEX = /Bearer\s+[A-Za-z0-9._-]+/g
function sanitize(v: unknown): unknown {
  if (typeof v === 'string') return v.replace(TOKEN_REGEX, 'Bearer ***')
  if (v instanceof Error) return { message: v.message, stack: v.stack, name: v.name }
  return v
}

function nowIso(): string {
  return new Date().toISOString()
}

// ---------- File output ---------------------------------------------------

let dataDir: string | null = null
let currentDate = ''
let currentBytes = 0
const MAX_BYTES = 50 * 1024 * 1024 // 50MB

export function configureLogFile(dir: string) {
  dataDir = dir
  currentDate = new Date().toISOString().slice(0, 10)
  currentBytes = 0
  if (existsSync(path.join(dir, 'logs', `constellation.${currentDate}.log`))) {
    stat(path.join(dir, 'logs', `constellation.${currentDate}.log`))
      .then((s) => (currentBytes = s.size))
      .catch(() => undefined)
  }
}

async function writeLine(line: string) {
  if (!dataDir) return
  const dir = path.join(dataDir, 'logs')
  await mkdir(dir, { recursive: true })
  const today = new Date().toISOString().slice(0, 10)
  if (today !== currentDate) {
    currentDate = today
    currentBytes = 0
  }
  const file = path.join(dir, `constellation.${today}.log`)
  if (currentBytes + line.length > MAX_BYTES) {
    const rotated = path.join(dir, `constellation.${today}-${Date.now()}.log`)
    await rename(file, rotated).catch(() => undefined)
    currentBytes = 0
  }
  await appendFile(file, line, 'utf8').catch(() => undefined)
  currentBytes += line.length
}

// ---------- Public API ----------------------------------------------------

function emit(level: Level, args: unknown[]) {
  if (LEVELS[level] < ACTIVE_LEVEL) return
  let message = ''
  let extra: LogFields = {}
  // 1-arg: just a message.  2-arg: pino-style (fields, msg) OR
  // winston-style (msg, fields).  We pick the form heuristically:
  // first arg being a string → (msg, fields), else (fields, msg).
  if (args.length === 0) {
    message = ''
  } else if (args.length === 1) {
    message = String(args[0])
  } else if (typeof args[0] === 'string') {
    message = String(args[0])
    if (typeof args[1] === 'object' && args[1] !== null) extra = args[1] as LogFields
  } else {
    if (typeof args[1] === 'string') message = args[1]
    if (typeof args[0] === 'object' && args[0] !== null) extra = args[0] as LogFields
  }
  const record: LogFields = {
    ts: nowIso(),
    level,
    msg: message,
    ...getRequestContext(),
  }
  for (const [k, v] of Object.entries(extra)) {
    record[k] = k === 'err' ? sanitize(v) : v
  }
  const line = JSON.stringify(record) + '\n'
  if (level === 'error') {
    console.error(line.trimEnd())
  } else if (level === 'warn') {
    console.warn(line.trimEnd())
  } else {
    console.log(line.trimEnd())
  }
  void writeLine(line)
}

export const logger = {
  debug: (...a: unknown[]) => emit('debug', a),
  info: (...a: unknown[]) => emit('info', a),
  warn: (...a: unknown[]) => emit('warn', a),
  error: (...a: unknown[]) => emit('error', a),
  /** Human-only startup banner.  Keeps tokens in plain text intentionally
   *  so admins can copy from `docker logs` on first run. */
  banner: (token: string, ctx: { port: number; dataDir: string; secretsFile: string; modulesDir: string }) => {
    const line = '─'.repeat(64)
    const human = [
      line,
      '  ✦  Constellation backend ready',
      line,
      `  ▸ Port       ${ctx.port}`,
      `  ▸ Data dir   ${ctx.dataDir}`,
      `  ▸ Secrets    ${ctx.secretsFile}`,
      `  ▸ Modules    ${ctx.modulesDir}`,
      line,
      `  ▸ API token  ${token}`,
      `                ^ paste this into the UI's first-run modal`,
      line,
    ].join('\n')
    console.log(human)
    void writeLine(
      JSON.stringify({
        ts: nowIso(),
        level: 'info',
        msg: 'banner',
        port: ctx.port,
        dataDir: ctx.dataDir,
        secretsFile: ctx.secretsFile,
        modulesDir: ctx.modulesDir,
        // Token is intentionally NOT persisted to the file.  Stdout is
        // for humans; the file is for grep / long-term forensics.
      }) + '\n',
    )
  },
}
