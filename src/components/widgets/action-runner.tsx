/**
 * ActionRunner — generic action-widget renderer.
 *
 * Implements analysis-report §3 (action ID mutex on the wire and
 * visually) and §4 (dependency-graph intercept modal).
 *
 *  · 409 Conflict responses from the backend flip us into "view
 *    existing run" mode and subscribe to *that* run's SSE stream.
 *  · Failed-secret dependencies disable the run button and pop a
 *    modal pointing the user at the Settings → Secrets panel.
 *  · Logs render in an xterm.js terminal, which uses Canvas/WebGL
 *    (DOM-safe for 10k+ lines, per analysis-report §2).
 *  · A live "Kill" button is mounted while the run is RUNNING
 *    (analysis-report B4 fix: action-runner kill UX).
 */
import { useEffect, useRef, useState } from 'react'
import { Terminal } from 'xterm'
import { FitAddon } from 'xterm-addon-fit'
import { Play, Square, AlertTriangle, Lock, Eye, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { secureFetch } from '@/lib/secure-fetch'
import { useSecretsStore } from '@/stores/secrets-store'
import { toastBus } from '@/components/app/toast-host'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ModuleManifest, RunRecord } from '@/types/manifest'
import { formatMs, formatRelative } from '@/lib/utils'
import { Link } from 'react-router-dom'

export function ActionRunner({ manifest }: { manifest: ModuleManifest }) {
  const qc = useQueryClient()
  const cfg = manifest.action!
  const failingDeps = useSecretsStore((s) => s.failingDeps)
  const failing = failingDeps(manifest.id, cfg.env_required)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [interviewOpen, setInterviewOpen] = useState(false)
  const [activeRunId, setActiveRunId] = useState<string | null>(null)
  const [viewRunId, setViewRunId] = useState<string | null>(null)
  const [liveState, setLiveState] = useState<RunRecord['state'] | null>(null)

  const runs = useQuery({
    queryKey: ['runs', manifest.id],
    queryFn: () =>
      secureFetch<{ runs: RunRecord[] }>(`/api/v1/actions/${manifest.id}/runs?limit=${cfg.show_recent_runs}`),
    refetchInterval: 15_000,
  })

  const trigger = async () => {
    if (failing.length > 0) {
      setInterviewOpen(true)
      return
    }
    if (cfg.confirm) {
      setConfirmOpen(true)
      return
    }
    await doRun()
  }

  const doRun = async () => {
    try {
      const r = await secureFetch<RunRecord>(`/api/v1/actions/${manifest.id}/run`, {
        method: 'POST',
        json: {},
        retriable: false,
      })
      setActiveRunId(r.run_id)
      setLiveState('PENDING')
      qc.invalidateQueries({ queryKey: ['runs', manifest.id] })
      toastBus.push({ tone: 'info', message: `${manifest.name} 已启动`, detail: r.run_id.slice(0, 8) })
    } catch (err: any) {
      // 409 → another run is alive; show it.
      if (err.status === 409 && err.body?.conflicting_run_id) {
        setViewRunId(err.body.conflicting_run_id)
        setLiveState('RUNNING')
        toastBus.push({
          tone: 'warning',
          message: '已有同名任务运行中',
          detail: '已切换到观察该任务的日志。',
        })
      } else {
        toastBus.push({
          tone: 'destructive',
          message: '启动失败',
          detail: err.body?.error ?? err.message,
        })
      }
    } finally {
      setConfirmOpen(false)
    }
  }

  const closeTerminal = () => {
    setActiveRunId(null)
    setViewRunId(null)
    setLiveState(null)
  }

  const killRunning = async (runId: string) => {
    try {
      await secureFetch(`/api/v1/actions/runs/${runId}/kill`, { method: 'POST', retriable: false })
      toastBus.push({ tone: 'warning', message: '已发送终止信号', detail: runId.slice(0, 8) })
    } catch (err: any) {
      toastBus.push({
        tone: 'destructive',
        message: '终止失败',
        detail: err.body?.error ?? err.message,
      })
    }
  }

  const currentRunId = activeRunId ?? viewRunId

  return (
    <div className="flex flex-col h-full min-h-0 gap-2">
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant={failing.length ? 'warning' : 'default'}
          onClick={trigger}
          className="gap-1.5"
        >
          {failing.length ? <Lock className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          运行
        </Button>
        {currentRunId && (liveState === 'PENDING' || liveState === 'RUNNING') && (
          <Button
            size="sm"
            variant="destructive"
            onClick={() => killRunning(currentRunId)}
            className="gap-1.5"
            aria-label="终止运行"
          >
            <Square className="h-3.5 w-3.5" />
            终止
          </Button>
        )}
        {currentRunId && (
          <Button size="sm" variant="ghost" onClick={closeTerminal}>
            关闭终端
          </Button>
        )}
        <div className="ml-auto flex flex-wrap gap-1">
          {cfg.env_required.map((k) => {
            const tested = useSecretsStore.getState().lastTested[k]
            const tone = failing.includes(k) ? 'destructive' : tested?.ok ? 'success' : 'muted'
            return (
              <Badge key={k} tone={tone as any} title={`依赖凭证 ${k}`}>
                {k}
              </Badge>
            )
          })}
        </div>
      </div>

      {currentRunId && (
        <LogTerminal
          runId={currentRunId}
          onClose={closeTerminal}
          onStateChange={setLiveState}
        />
      )}

      {!currentRunId && (
        <div className="flex-1 min-h-0 overflow-auto">
          <RecentRuns runs={runs.data?.runs ?? []} onOpen={(id) => {
            setViewRunId(id)
            setLiveState('RUNNING')
          }} />
        </div>
      )}

      <Dialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`运行 ${manifest.name}？`}
        description={
          <div className="space-y-2 mt-2">
            <div className="rounded-md border border-border bg-muted/40 p-2 font-mono text-xs">
              <div className="text-muted-foreground">command</div>
              <div className="break-all">{cfg.command.join(' ')}</div>
              <div className="text-muted-foreground mt-2">working dir</div>
              <div className="break-all">{cfg.working_dir}</div>
            </div>
            <ul className="text-xs space-y-1">
              <li>· 超时 {cfg.timeout}s 后整棵进程树被 SIGKILL（分析报告 §3.2）。</li>
              <li>· 同一 Action 已在运行时再次触发将返回 409。 </li>
              {cfg.env_required.length > 0 && (
                <li>· 缺少 {cfg.env_required.join(', ')} 会以 412 拒绝启动。</li>
              )}
            </ul>
            {cfg.env_required.length > 0 && (
              <div className="rounded-md border border-border bg-card/40 p-2">
                <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                  依赖凭证状态
                </div>
                <ul className="text-xs space-y-0.5">
                  {cfg.env_required.map((k) => {
                    const t = useSecretsStore.getState().lastTested[k]
                    const ok = t?.ok === true
                    const err = t?.ok === false
                    const fresh = !t
                    const tone = ok
                      ? 'text-success'
                      : err
                        ? 'text-destructive'
                        : 'text-muted-foreground'
                    const tag = ok ? '✓ 已通过' : err ? '✗ 异常' : '— 未测活'
                    return (
                      <li key={k} className="flex items-center gap-2 font-mono">
                        <span className="truncate">{k}</span>
                        <span className={`ml-auto ${tone}`}>
                          {tag}
                          {fresh || !t?.note ? '' : ` · ${t.note}`}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </div>
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
            取消
          </Button>
          <Button onClick={doRun}>确认运行</Button>
        </div>
      </Dialog>

      <Dialog
        open={interviewOpen}
        onOpenChange={setInterviewOpen}
        title={
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning" />
            依赖凭证异常
          </span>
        }
        description={
          <span>
            检测到以下关联的前置凭证 <strong>状态异常</strong>，系统已锁定该脚本运行：
            <span className="block mt-1 font-mono text-xs">
              {failing.join(' · ')}
            </span>
            请前往 <Link to="/settings/secrets" className="text-primary underline">密钥管理</Link> 修复相关服务权限后重试。
          </span>
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button asChild>
            <Link to="/settings/secrets">前往密钥面板</Link>
          </Button>
          <Button variant="ghost" onClick={() => setInterviewOpen(false)}>
            关闭
          </Button>
        </div>
      </Dialog>
    </div>
  )
}

function RecentRuns({ runs, onOpen }: { runs: RunRecord[]; onOpen: (id: string) => void }) {
  if (runs.length === 0) {
    return (
      <div className="text-xs text-muted-foreground py-6 text-center">尚未运行过</div>
    )
  }
  return (
    <ul className="space-y-1 text-xs">
      {runs.map((r) => (
        <li
          key={r.run_id}
          className="flex items-center gap-2 rounded-md border border-border/60 bg-card/40 px-2 py-1.5 hover:bg-accent/40 cursor-pointer"
          onClick={() => onOpen(r.run_id)}
        >
          <StateDot state={r.state} />
          <div className="flex-1 min-w-0">
            <div className="font-mono text-[10px] text-muted-foreground truncate">
              {r.run_id.slice(0, 8)}
            </div>
            <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
              <span>{formatRelative(r.started_at)}</span>
              <span>·</span>
              <span>{formatMs(r.duration_ms)}</span>
              {r.exit_code != null && (
                <>
                  <span>·</span>
                  <span className="font-mono">exit {r.exit_code}</span>
                </>
              )}
            </div>
          </div>
          <Eye className="h-3.5 w-3.5 text-muted-foreground" />
        </li>
      ))}
    </ul>
  )
}

function StateDot({ state }: { state: RunRecord['state'] }) {
  const map: Record<string, string> = {
    PENDING: 'bg-muted-foreground',
    RUNNING: 'bg-info animate-pulse',
    EXITED: 'bg-success',
    TIMEOUT: 'bg-warning',
    FAILED: 'bg-destructive',
  }
  return <span className={`h-2 w-2 rounded-full ${map[state]}`} />
}

function LogTerminal({
  runId,
  onClose,
  onStateChange,
}: {
  runId: string
  onClose: () => void
  onStateChange: (s: RunRecord['state']) => void
}) {
  const termRef = useRef<HTMLDivElement>(null)
  const term = useRef<Terminal | null>(null)
  const fit = useRef<FitAddon | null>(null)
  const esRef = useRef<EventSource | null>(null)
  const [ended, setEnded] = useState(false)
  const [duration, setDuration] = useState<number | null>(null)
  const [exit, setExit] = useState<number | null>(null)
  const [state, setState] = useState<RunRecord['state']>('PENDING')

  useEffect(() => {
    if (!termRef.current) return
    const t = new Terminal({
      fontFamily: 'JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: 12,
      lineHeight: 1.2,
      convertEol: true,
      cursorBlink: false,
      disableStdin: true,
      theme: {
        background: 'transparent',
        foreground: getComputedStyle(document.documentElement).getPropertyValue('--foreground') || '#e5e7eb',
        cursor: 'transparent',
        selectionBackground: 'rgba(34, 231, 238, 0.25)',
      },
      scrollback: 5000,
    })
    const f = new FitAddon()
    t.loadAddon(f)
    t.open(termRef.current)
    try {
      f.fit()
    } catch {
      // ignore initial layout glitches
    }
    term.current = t
    fit.current = f
    const onResize = () => {
      try {
        f.fit()
      } catch {
        // ignored
      }
    }
    window.addEventListener('resize', onResize)
    const ro = new ResizeObserver(onResize)
    ro.observe(termRef.current)
    return () => {
      window.removeEventListener('resize', onResize)
      ro.disconnect()
      t.dispose()
    }
  }, [])

  useEffect(() => {
    onStateChange(state)
  }, [state, onStateChange])

  useEffect(() => {
    const url = `/api/v1/actions/runs/${runId}/stream`
    const es = new EventSource(url, { withCredentials: false })
    esRef.current = es
    es.addEventListener('stdout', (e) => term.current?.write((e as MessageEvent).data))
    es.addEventListener('stderr', (e) => {
      term.current?.write('\x1b[31m' + (e as MessageEvent).data + '\x1b[0m')
    })
    es.addEventListener('meta', (e) => term.current?.write('\x1b[36m' + (e as MessageEvent).data + '\x1b[0m'))
    es.addEventListener('end', (e) => {
      try {
        const payload = JSON.parse((e as MessageEvent).data)
        setState(payload.state)
        setExit(payload.exit_code)
        setEnded(true)
      } catch {
        setEnded(true)
      }
      es.close()
    })
    es.addEventListener('ping', () => undefined)
    es.onerror = () => {
      // Auto-retry handled by browser.  We just stop showing a "running" badge
      // after a long silence.
    }
    return () => {
      es.close()
    }
  }, [runId])

  useEffect(() => {
    let s: number | null = null
    if (state === 'PENDING' || state === 'RUNNING') {
      s = window.setInterval(() => {
        secureFetch<RunRecord>(`/api/v1/actions/runs/${runId}`).then((r) => {
          if (r.ended_at) setDuration(r.duration_ms ?? null)
        }).catch(() => undefined)
      }, 2000)
    }
    return () => {
      if (s) window.clearInterval(s)
    }
  }, [state, runId])

  return (
    <div className="rounded-md border border-border bg-card/40 overflow-hidden flex flex-col flex-1 min-h-0">
      <div className="flex items-center gap-2 px-2 py-1 border-b border-border/60 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
        <span className={`h-2 w-2 rounded-full ${state === 'EXITED' ? 'bg-success' : state === 'FAILED' || state === 'TIMEOUT' ? 'bg-destructive' : 'bg-info animate-pulse'}`} />
        <span>{state}</span>
        {exit != null && <span>· exit {exit}</span>}
        {duration != null && <span>· {formatMs(duration)}</span>}
        <span className="ml-auto font-mono normal-case tracking-normal text-muted-foreground/60">
          {runId.slice(0, 8)}
        </span>
        {ended && (
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <RotateCcw className="h-3 w-3" />
          </button>
        )}
      </div>
      <div ref={termRef} className="flex-1 min-h-0 p-1.5 overflow-hidden" />
    </div>
  )
}
