import { Activity } from 'lucide-react'
import { useHealthStore } from '@/stores/health-store'
import { cn } from '@/lib/utils'

const TONE: Record<string, string> = {
  ok: 'text-success',
  degraded: 'text-warning',
  down: 'text-destructive',
  unknown: 'text-muted-foreground',
}

export function StatusDot({ showLabel = true }: { showLabel?: boolean }) {
  const { overall, ts } = useHealthStore()
  return (
    <div
      className={cn(
        'flex items-center gap-1.5 rounded-md px-2 h-8 text-xs',
        'border border-border bg-card/60',
      )}
      title={ts ? `最后更新 ${new Date(ts).toLocaleTimeString()}` : '尚未同步'}
    >
      <Activity className={cn('h-3.5 w-3.5', TONE[overall])} />
      {showLabel && (
        <span className="hidden md:inline font-mono uppercase tracking-wider">{overall}</span>
      )}
      <span className="relative flex h-2 w-2">
        <span
          className={cn(
            'absolute inline-flex h-full w-full rounded-full opacity-75',
            overall === 'ok' && 'bg-success animate-ping',
            overall === 'degraded' && 'bg-warning animate-pulse',
            overall === 'down' && 'bg-destructive animate-pulse',
          )}
        />
        <span
          className={cn(
            'relative inline-flex rounded-full h-2 w-2',
            overall === 'ok' && 'bg-success',
            overall === 'degraded' && 'bg-warning',
            overall === 'down' && 'bg-destructive',
            overall === 'unknown' && 'bg-muted-foreground',
          )}
        />
      </span>
    </div>
  )
}
