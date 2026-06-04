import { Activity, Cpu, HardDrive, MemoryStick, Wifi } from 'lucide-react'
import type { ModuleManifest } from '@/types/manifest'

interface HealthSnapshot {
  cpu: number
  mem: number
  disk: number
  net_rx: number
  net_tx: number
  uptime_s: number
}

/**
 * 极简的系统健康卡片 — 由后端聚合，data-widget 协议下发。
 * 真正的接口路径由 manifest.endpoint 决定；这里给出一个 demo 渲染
 * 逻辑，让 M1 验收有视觉。
 */
export function SystemHealth({ manifest }: { manifest: ModuleManifest }) {
  // We import dynamically only to avoid circular types in some builds.
  // Using a manual data hook here keeps the file independent of the
  // generic DataWidget.
  return <SystemHealthInner manifest={manifest} />
}

import { useQuery } from '@tanstack/react-query'
import { secureFetch } from '@/lib/secure-fetch'

function SystemHealthInner({ manifest }: { manifest: ModuleManifest }) {
  const { data, isLoading } = useQuery({
    queryKey: ['system-health', manifest.id],
    queryFn: () => secureFetch<HealthSnapshot>(`/api/v1/modules/${manifest.id}/data`),
    refetchInterval: 5_000,
  })
  if (isLoading || !data) {
    return (
      <div className="grid grid-cols-2 gap-2 text-xs">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-10 rounded bg-muted animate-pulse-slow" />
        ))}
      </div>
    )
  }
  const items = [
    { icon: Cpu, label: 'CPU', value: `${data.cpu.toFixed(0)}%` },
    { icon: MemoryStick, label: 'MEM', value: `${data.mem.toFixed(0)}%` },
    { icon: HardDrive, label: 'DISK', value: `${data.disk.toFixed(0)}%` },
    { icon: Wifi, label: 'NET', value: `${(data.net_rx + data.net_tx).toFixed(0)}k/s` },
  ]
  return (
    <div className="grid grid-cols-2 gap-2">
      {items.map((i) => (
        <div key={i.label} className="rounded-md border border-border bg-card/40 p-2 flex items-center gap-2">
          <i.icon className="h-3.5 w-3.5 text-muted-foreground" />
          <div>
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{i.label}</div>
            <div className="text-sm font-mono font-semibold">{i.value}</div>
          </div>
        </div>
      ))}
      <div className="col-span-2 flex items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
        <Activity className="h-3 w-3" />
        uptime {Math.floor(data.uptime_s / 3600)}h
      </div>
    </div>
  )
}
