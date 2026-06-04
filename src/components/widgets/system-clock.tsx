import { useEffect, useState } from 'react'
import { Clock } from 'lucide-react'
import type { ModuleManifest } from '@/types/manifest'

/**
 * A "system clock" widget used in M1 acceptance — a zero-side-effect
 * widget that demonstrates the data-widget contract end-to-end.
 */
export function SystemClock({ manifest }: { manifest: ModuleManifest }) {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="h-full flex flex-col items-start justify-center gap-1.5 font-mono">
      <div className="flex items-center gap-2 text-muted-foreground text-[10px] uppercase tracking-widest">
        <Clock className="h-3.5 w-3.5" />
        Local · NAS
      </div>
      <div className="text-3xl font-semibold tabular tracking-tight">
        {now.toLocaleTimeString('zh-CN', { hour12: false })}
      </div>
      <div className="text-xs text-muted-foreground">
        {now.toLocaleDateString('zh-CN', { weekday: 'long', month: 'long', day: 'numeric' })}
      </div>
    </div>
  )
}
