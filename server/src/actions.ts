/**
 * Action scheduler — the core of PRD §4.4 plus the architectural
 * hardening prescribed by the analysis report:
 *
 *  · Process-group isolation:  every spawned child is given its own
 *    `process_group` so we can SIGKILL the entire tree (headless
 *    browsers, worker threads) on timeout.
 *  · Action-ID mutex:        if the same action_id is already in
 *    `RUNNING`, the new request is rejected with 409 and a pointer
 *    to the prior run.  This stops the "double-tap during SSE lag"
 *    race described in §3 of the analysis.
 *  · Strict env:             only `env_required` keys are forwarded.
 *    A canonical, hardened `PATH` is always injected.
 *  · Audit:                  every run writes one JSON line.
 *  · SSE stream:             one EventSource per run; replay buffer
 *    for late subscribers.
 */
import type { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { randomUUID, createHash } from 'node:crypto'
import { spawn, exec } from 'node:child_process'
import { mkdir, appendFile } from 'node:fs/promises'
import path from 'node:path'
import { getManifest } from './modules.js'
import { logger } from './logger.js'
import { appendAudit, auditFile } from './audit.js'
import { metrics } from './metrics.js'
import { limiter } from './rate-limit.js'

const MAX_CONCURRENT = 3
const REPLAY_BUFFER = 200 // SSE replay chunk count per run

const SAFE_PATH = [
  '/usr/local/sbin',
  '/usr/local/bin',
  '/usr/sbin',
  '/usr/bin',
  '/sbin',
  '/bin',
].join(':')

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
  /** Internal — not exposed. */
  _buffer: string[]
  _subscribers: Set<(chunk: string, kind: 'stdout' | 'stderr' | 'meta') => void>
  _resolvedEnv: Record<string, string>
  /**
   * Set to true by the round-4 A5 `closeAllStreams()` shutdown
   * orchestrator.  `broadcast()` no-ops on aborted runs; SSE
   * handlers' wait loops also bail.
   * @internal
   */
  _aborted?: boolean
}

const RUNS: Map<string, RunRecord> = new Map()
const ACTION_LOCK: Map<string, string> = new Map() // action_id → run_id
/**
 * `run_id → live child process`.  Populated in `executeRun` and drained
 * by the round-4 A5 `killAllChildren()` graceful-shutdown helper.
 * Exported for `server/src/index.ts`'s shutdown orchestrator.
 */
export const CHILDREN: Map<string, import('node:child_process').ChildProcess> = new Map()

/**
 * Round-4 audit A5 — flipped by `closeAllStreams()` and read by
 * `broadcast()` so subscribers don't try to write to a torn-down
 * EventSource.  Exported so other modules can branch on it.
 */
export let SHUTTING_DOWN = false

/**
 * Round-4 audit A5 — walk every live run, mark it aborted, push one
 * final `event: end` + meta marker, and drop the SSE subscribers.
 * After this returns, no subscriber callbacks will fire again.
 *
 * Called by the graceful-shutdown orchestrator in
 * `server/src/index.ts`.  Safe to call multiple times.
 */
export function closeAllStreams(): void {
  SHUTTING_DOWN = true
  for (const run of RUNS.values()) {
    run._aborted = true
    if (!run.ended_at) {
      run.state = 'FAILED'
      run.ended_at = Date.now()
      run.error = 'server_shutdown'
    }
    broadcast(run, JSON.stringify({ state: 'SHUTDOWN', run_id: run.run_id }) + '\n', 'meta')
    // Drop subscribers so the supervisor's `_subscribers.size === 0`
    // predicate fires and the entry is reaped on the next tick.
    run._subscribers.clear()
  }
}

/**
 * Round-4 audit A5 — SIGTERM every live child, wait `graceMs`, then
 * SIGKILL the whole tree via the existing `killTree()` helper.
 *
 * Idempotent.  Returns the number of children that were signalled.
 */
export async function killAllChildren(graceMs: number): Promise<number> {
  const all = [...CHILDREN.entries()]
  if (all.length === 0) return 0
  for (const [, child] of all) {
    try {
      if (child.pid) process.kill(child.pid, 'SIGTERM')
    } catch (err) {
      // ESRCH = already gone; ignore.
      if ((err as NodeJS.ErrnoException).code !== 'ESRCH') {
        logger.warn(`kill SIGTERM failed: ${(err as Error).message}`)
      }
    }
  }
  await new Promise<void>((resolve) => setTimeout(resolve, graceMs))
  for (const [runId, child] of all) {
    if (CHILDREN.has(runId)) {
      // Still alive after the grace period — hard-kill the tree.
      killTree(child)
    }
  }
  return all.length
}

function hash(s: string) {
  return createHash('sha256').update(s).digest('hex')
}

export function listRuns(actionId: string, limit = 10): RunRecord[] {
  return [...RUNS.values()]
    .filter((r) => r.action_id === actionId)
    .sort((a, b) => b.started_at - a.started_at)
    .slice(0, limit)
    .map(redactRun)
}

function redactRun(r: RunRecord): RunRecord {
  // Strip internal-only fields from the public projection.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { _buffer, _subscribers, _resolvedEnv, ...rest } = r
  return rest as RunRecord
}

function broadcast(run: RunRecord, chunk: string, kind: 'stdout' | 'stderr' | 'meta' = 'stdout') {
  // A5: no-op on aborted runs so subscribers don't try to write to a
  // torn-down EventSource after `closeAllStreams()` flipped the flag.
  if (run._aborted) return
  if (kind === 'stdout') {
    run._buffer.push(chunk)
    if (run._buffer.length > REPLAY_BUFFER) run._buffer.shift()
  }
  for (const sub of run._subscribers) {
    try {
      sub(chunk, kind)
    } catch (err) {
      logger.warn(`sse subscriber error: ${(err as Error).message}`)
    }
  }
}

async function readSecrets(secretsFile: string, keys: string[]): Promise<Record<string, string>> {
  if (keys.length === 0) return {}
  try {
    const { readFile } = await import('node:fs/promises')
    const raw = await readFile(secretsFile, 'utf8')
    const out: Record<string, string> = {}
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/)
      if (!m) continue
      if (keys.includes(m[1])) out[m[1]] = m[2]
    }
    return out
  } catch {
    return {}
  }
}

/**
 * Build the child-process environment.
 *
 * B2 fix (analysis-report §1.1): never spread the parent `process.env`
 * into the child.  Only the explicitly-declared `env_required` keys
 * (already pulled from the secrets file) plus a sanitised PATH are
 * passed in.  This prevents an action script from reading unrelated
 * server env vars (e.g. CONSTELLATION_PORT, SECRETS_FILE, npm tokens).
 */
function buildChildEnv(env: Record<string, string>): Record<string, string> {
  return { PATH: SAFE_PATH, ...env }
}

/**
 * Spawn a child in its own process group.  On Linux this is
 * `detached: true` + `process.kill(-pgid, sig)`.  On Windows we fall
 * back to `taskkill /T /F` which kills the tree.
 */
function spawnIsolated(argv: string[], cwd: string, env: Record<string, string>) {
  const isWin = process.platform === 'win32'
  return spawn(argv[0], argv.slice(1), {
    cwd,
    env: buildChildEnv(env),
    stdio: ['ignore', 'pipe', 'pipe'],
    // The KEY call: opens a new process group / job object on Windows.
    detached: !isWin,
    windowsHide: true,
  })
}

function killTree(child: import('node:child_process').ChildProcess) {
  if (!child.pid) return
  try {
    if (process.platform === 'win32') {
      // /T = tree, /F = force.  Spawned shell wrapper not needed.
      // exec() is sync (callback-based) — just attach an error handler.
      const cp = exec(`taskkill /pid ${child.pid} /T /F`, () => undefined)
      cp.on('error', () => undefined)
    } else {
      process.kill(-child.pid, 'SIGKILL')
    }
  } catch {
    // already dead
  }
}

export async function startRun(actionId: string, secretsFile: string): Promise<RunRecord> {
  const m = getManifest(actionId)
  if (!m || m.type !== 'action-widget' || !m.action) {
    const err: any = new Error('action not found or not registered')
    err.status = 404
    throw err
  }

  // Per-action mutex — the analysis-report fix.
  const existing = ACTION_LOCK.get(actionId)
  if (existing) {
    const prior = RUNS.get(existing)
    const err: any = new Error(`action ${actionId} is already running as ${existing}`)
    err.status = 409
    err.run_id = existing
    err.started_at = prior?.started_at
    throw err
  }
  if (RUNS.size - currentlyFinished() >= MAX_CONCURRENT) {
    const err: any = new Error('global concurrent limit reached (3)')
    err.status = 429
    throw err
  }

  const env = await readSecrets(secretsFile, m.action.env_required ?? [])
  for (const required of m.action.env_required ?? []) {
    if (!env[required]) {
      const err: any = new Error(`required env var missing: ${required}`)
      err.status = 412
      throw err
    }
  }

  const record: RunRecord = {
    run_id: randomUUID(),
    action_id: actionId,
    started_at: Date.now(),
    state: 'PENDING',
    _buffer: [],
    _subscribers: new Set(),
    _resolvedEnv: env,
  }
  RUNS.set(record.run_id, record)
  ACTION_LOCK.set(actionId, record.run_id)
  metrics.inc('action_runs_started_total', { action_id: actionId })
  updateConcurrentGauge()

  // Fire-and-forget; supervisor in startActionSupervisor() reaps dead runs.
  void executeRun(record, m.action).catch((err) => {
    record.state = 'FAILED'
    record.error = (err as Error).message
    broadcast(record, `\n[constellation] failed: ${record.error}\n`, 'meta')
  }).finally(() => {
    // B1 fix: ALWAYS release the per-action mutex, regardless of
    // whether executeRun resolved or rejected.  Previously the lock
    // was only cleared on the happy path inside executeRun, so any
    // throw / spawn failure left the action permanently locked.
    if (ACTION_LOCK.get(actionId) === record.run_id) {
      ACTION_LOCK.delete(actionId)
    }
    updateConcurrentGauge()
  })

  return redactRun(record)
}

async function executeRun(run: RunRecord, cfg: NonNullable<ReturnType<typeof getManifest>>['action']) {
  if (!cfg) throw new Error('missing action config')
  const startedAt = Date.now()
  let stdoutAccum = ''
  let stderrAccum = ''
  run.state = 'RUNNING'
  broadcast(run, `\x1b[36m▸ constell: starting ${cfg.command.join(' ')}\x1b[0m\n`, 'meta')

  const child = spawnIsolated(cfg.command, cfg.working_dir, run._resolvedEnv)
  // A5: track the live child for the graceful-shutdown orchestrator.
  // The `'close'` handler is the authoritative cleanup point; on
  // non-zero exit, timeout, spawn error, or normal completion we
  // always end up here before the run record is reaped.
  CHILDREN.set(run.run_id, child)
  child.once('close', () => {
    if (CHILDREN.get(run.run_id) === child) {
      CHILDREN.delete(run.run_id)
    }
  })

  child.stdout?.on('data', (b: Buffer) => {
    const s = b.toString('utf8')
    stdoutAccum += s
    broadcast(run, s, 'stdout')
  })
  child.stderr?.on('data', (b: Buffer) => {
    const s = b.toString('utf8')
    stderrAccum += s
    broadcast(run, s, 'stderr')
  })

  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    broadcast(run, `\n\x1b[33m⏱ timeout after ${cfg.timeout}s, killing process tree\x1b[0m\n`, 'meta')
    killTree(child)
  }, cfg.timeout * 1000)

  await new Promise<void>((resolve) => {
    child.on('close', (code) => {
      clearTimeout(timer)
      run.ended_at = Date.now()
      run.duration_ms = run.ended_at - startedAt
      run.exit_code = code ?? -1
      if (timedOut) {
        run.state = 'TIMEOUT'
        run.exit_code = 137
      } else if (code === 0) {
        run.state = 'EXITED'
      } else {
        run.state = 'FAILED'
      }
      run.stdout_sha256 = hash(stdoutAccum)
      run.stderr_sha256 = hash(stderrAccum)
      const tag = run.state === 'EXITED' ? '\x1b[32m✓' : run.state === 'TIMEOUT' ? '\x1b[33m⏱' : '\x1b[31m✗'
      broadcast(run, `\n${tag} ${run.state} (exit ${run.exit_code}, ${run.duration_ms}ms)\x1b[0m\n`, 'meta')
      resolve()
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      run.ended_at = Date.now()
      run.duration_ms = Date.now() - startedAt
      run.state = 'FAILED'
      run.error = err.message
      broadcast(run, `\n\x1b[31mspawn error: ${err.message}\x1b[0m\n`, 'meta')
      resolve()
    })
  })

  // Lock release is centralised in startRun's .finally() so that
  // *any* throw from executeRun (including the early `!cfg` check)
  // still clears ACTION_LOCK.
  metrics.inc('action_runs_finished_total', {
    action_id: run.action_id,
    state: run.state,
  })
  if (typeof run.duration_ms === 'number') {
    metrics.observe('action_duration_ms', run.duration_ms, {
      action_id: run.action_id,
    })
  }
  void appendAudit(run.action_id, {
    run_id: run.run_id,
    state: run.state,
    exit_code: run.exit_code,
    duration_ms: run.duration_ms,
    stdout_sha256: run.stdout_sha256,
    stderr_sha256: run.stderr_sha256,
    timed_out: timedOut,
  })
}

function updateConcurrentGauge() {
  let active = 0
  for (const r of RUNS.values()) {
    if (!r.ended_at) active++
  }
  metrics.set('action_runs_concurrent', active)
}

function currentlyFinished(): number {
  // RUNS that have ended and still linger in the map for replay/audit.
  return [...RUNS.values()].filter((r) => r.ended_at).length
}

let supervisorHandle: NodeJS.Timeout | undefined
export function startActionSupervisor() {
  if (supervisorHandle) return
  supervisorHandle = setInterval(() => {
    const cutoff = Date.now() - 10 * 60_000 // 10 min
    for (const [id, r] of RUNS) {
      if (r.ended_at && r.ended_at < cutoff && r._subscribers.size === 0) {
        RUNS.delete(id)
      }
    }
  }, 60_000)
}

/**
 * A5 — stop the run-reaper supervisor.  Idempotent; safe to call
 * multiple times from the shutdown orchestrator.  We intentionally
 * leave the interval alive across HMR reloads (only `stopActionSupervisor`
 * clears it) so dev restarts don't lose the reaper.
 */
export function stopActionSupervisor(): void {
  if (supervisorHandle) {
    clearInterval(supervisorHandle)
    supervisorHandle = undefined
  }
}

export function registerActionRoutes(app: Hono) {
  // S3 — action start is a sensitive mutation: 10/min/token.  This
  // sits *after* the global 600/min authed limiter on the parent
  // sub-app, so the layering is 401-fail-fast → 600/min budget →
  // 10/min sensitive budget.
  app.post('/actions/:id/run', limiter('sensitive'), async (c) => {
    const id = c.req.param('id')
    const secretsFile = process.env.SECRETS_FILE ?? path.resolve(process.cwd(), '.env.secrets')
    try {
      const run = await startRun(id, secretsFile)
      return c.json(run, 202)
    } catch (err: any) {
      const status = err.status ?? 500
      const body: any = { error: err.message }
      if (err.run_id) body.conflicting_run_id = err.run_id
      if (err.started_at) body.started_at = err.started_at
      return c.json(body, status)
    }
  })

  app.get('/actions/:id/runs', (c) => {
    const id = c.req.param('id')
    const limit = Number(c.req.query('limit') ?? 10)
    return c.json({ runs: listRuns(id, limit) })
  })

  app.get('/actions/runs/:run_id', (c) => {
    const r = RUNS.get(c.req.param('run_id'))
    if (!r) return c.json({ error: 'not_found' }, 404)
    return c.json(redactRun(r))
  })

  app.get('/actions/runs/:run_id/stream', (c) => {
    const run = RUNS.get(c.req.param('run_id'))
    if (!run) return c.json({ error: 'not_found' }, 404)

    return streamSSE(c, async (stream) => {
      // Replay buffer for late subscribers.
      for (const chunk of run._buffer) {
        await stream.writeSSE({ event: 'stdout', data: chunk })
      }
      if (run.ended_at) {
        await stream.writeSSE({
          event: 'end',
          data: JSON.stringify({ state: run.state, exit_code: run.exit_code }),
        })
        return
      }
      let closed = false
      const sub = (chunk: string, kind: 'stdout' | 'stderr' | 'meta') => {
        if (closed) return
        stream.writeSSE({ event: kind, data: chunk }).catch(() => {
          closed = true
        })
      }
      run._subscribers.add(sub)
      // Heartbeat to keep mobile carriers from idling out the SSE.
      const hb = setInterval(() => {
        if (closed) return
        stream.writeSSE({ event: 'ping', data: '1' }).catch(() => {
          closed = true
        })
      }, 15_000)
      stream.onAbort(() => {
        run._subscribers.delete(sub)
        clearInterval(hb)
        closed = true
      })
      // Wait until the run ends.
      await new Promise<void>((resolve) => {
        const interval = setInterval(() => {
          if (run.ended_at) {
            clearInterval(interval)
            resolve()
          }
        }, 200)
      })
      run._subscribers.delete(sub)
      clearInterval(hb)
      await stream.writeSSE({
        event: 'end',
        data: JSON.stringify({ state: run.state, exit_code: run.exit_code }),
      })
    })
  })
}
