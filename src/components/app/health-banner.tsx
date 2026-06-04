/**
 * HealthBanner — round-3 audit H5.
 *
 * Polls `/api/v1/health` every 10s.  When the cached snapshot is
 * `degraded`, `down`, or older than 2× the probe interval (`stale`),
 * shows a slim warning strip under the TopBar with the failing module
 * ids and a one-click "recheck" button.  Auto-dismisses when the
 * next probe comes back clean.
 */
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, RotateCw, X } from 'lucide-react'
import { useState } from 'react'
import { secureFetch } from '@/lib/secure-fetch'
import { Button } from '@/components/ui/button'

interface HealthSnapshot {
  ok: boolean
  overall: 'ok' | 'degraded' | 'down' | 'unknown'
  modules: { id: string; ok: boolean; status: number; error?: string }[]
  ms: number
  ts: string
  nextProbeAt?: string
  stale: boolean
}

export function HealthBanner() {
  const [dismissed, setDismissed] = useState(false)
  const health = useQuery({
    queryKey: ['health-banner'],
    queryFn: () => secureFetch<HealthSnapshot>('/api/v1/health'),
    refetchInterval: 10_000,
    staleTime: 5_000,
    retry: 1,
  })
  const snap = health.data
  if (!snap) return null
  if (snap.overall === 'ok' && !snap.stale) {
    // reset dismissal on recovery so a future regression surfaces
    if (dismissed) setDismissed(false)
    return null
  }
  if (dismissed) return null
  const failing = snap.modules.filter((m) => !m.ok).map((m) => m.id)
  const tone = snap.overall === 'down' || snap.stale ? 'destructive' : 'warning'
  const isStale = snap.stale === true
  const title = isStale
    ? '健康探针数据已过期'
    : snap.overall === 'down'
    ? '所有数据源不可达'
    : '部分数据源不可达'
  return (
    <div
      role="status"
      className={
        tone === 'destructive'
          ? 'flex items-center gap-3 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive-foreground'
          : 'flex items-center gap-3 border-b border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground'
      }
    >
      <AlertTriangle className={tone === 'destructive' ? 'h-4 w-4 text-destructive' : 'h-4 w-4 text-warning'} />
      <div className="flex-1 min-w-0">
        <span className="font-semibold">{title}</span>
        {failing.length > 0 && (
          <span className="ml-2 font-mono text-[11px] opacity-80">
            {failing.join(', ')}
          </span>
        )}
        {snap.nextProbeAt && (
          <span className="ml-2 text-[10px] opacity-60">
            下次探针 {new Date(snap.nextProbeAt).toLocaleTimeString()}
          </span>
        )}
      </div>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="立即探针"
        onClick={() => health.refetch()}
        disabled={health.isFetching}
      >
        <RotateCw className={health.isFetching ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="关闭提示"
        onClick={() => setDismissed(true)}
      >
        <X className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}
