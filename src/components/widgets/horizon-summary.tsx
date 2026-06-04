import { useQuery } from '@tanstack/react-query'
import { Newspaper } from 'lucide-react'
import { secureFetch } from '@/lib/secure-fetch'
import { EmptyState } from '@/components/ui/empty-state'
import { formatRelative } from '@/lib/utils'
import type { ModuleManifest } from '@/types/manifest'

interface Summary {
  title: string
  source: string
  ts: number
  url?: string
}

export function HorizonSummary({ manifest }: { manifest: ModuleManifest }) {
  const { data, isLoading } = useQuery({
    queryKey: ['horizon', manifest.id],
    queryFn: () => secureFetch<{ items: Summary[] }>(`/api/v1/modules/${manifest.id}/data`),
    refetchInterval: 60_000,
  })
  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-3 rounded bg-muted animate-pulse-slow" />
        ))}
      </div>
    )
  }
  const items = data?.items ?? []
  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Newspaper className="h-5 w-5" />}
        title="今日暂无摘要"
        description="运行 Horizon 抓取后，这里会显示生成的摘要列表。"
      />
    )
  }
  return (
    <ul className="space-y-1.5 text-xs">
      {items.slice(0, 6).map((s, i) => (
        <li key={i} className="border-b border-border/40 last:border-0 pb-1.5">
          <div className="font-medium leading-tight">{s.title}</div>
          <div className="flex items-center gap-2 text-[10px] text-muted-foreground font-mono mt-0.5">
            <span>{s.source}</span>
            <span>·</span>
            <span>{formatRelative(s.ts)}</span>
          </div>
        </li>
      ))}
    </ul>
  )
}
