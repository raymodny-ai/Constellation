import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { FileText, ArrowRight } from 'lucide-react'
import { secureFetch } from '@/lib/secure-fetch'
import { formatRelative } from '@/lib/utils'
import type { ModuleManifest } from '@/types/manifest'
import { EmptyState } from '@/components/ui/empty-state'

interface Report {
  filename: string
  title: string
  ts: number
  excerpt: string
  severity: 'green' | 'amber' | 'red'
}

/**
 * CRO 风险头条 — reads the most recent Markdown report from the
 * Qlib1 / CRO backend and shows its first paragraph + severity dot.
 *
 * The endpoint contract is *not* part of the Constellation repo; we
 * use a generic shape and the host can return whatever it has.
 */
export function CroToday({ manifest }: { manifest: ModuleManifest }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['cro-today', manifest.id],
    queryFn: () => secureFetch<{ reports: Report[] }>(`/api/v1/modules/${manifest.id}/data`),
    refetchInterval: 60_000,
  })

  if (isLoading) {
    return (
      <div className="space-y-2">
        <div className="h-3 w-1/2 rounded bg-muted animate-pulse-slow" />
        <div className="h-3 w-3/4 rounded bg-muted animate-pulse-slow" />
        <div className="h-3 w-2/3 rounded bg-muted animate-pulse-slow" />
      </div>
    )
  }
  if (error || !data?.reports?.length) {
    return (
      <EmptyState
        icon={<FileText className="h-5 w-5" />}
        title="暂无 CRO 报告"
        description="还没有任何 risk-report-*.md 被生成。试试点击『立即生成 CRO 风险快报』动作卡片。"
      />
    )
  }
  const r = data.reports[0]
  return (
    <Link to={`/?focus=${manifest.id}`} className="block h-full group">
      <div className="flex items-center gap-2 mb-1.5">
        <span
          className={`h-2.5 w-2.5 rounded-full ${
            r.severity === 'red'
              ? 'bg-destructive'
              : r.severity === 'amber'
                ? 'bg-warning'
                : 'bg-success'
          }`}
        />
        <span className="text-sm font-semibold truncate">{r.title}</span>
      </div>
      <p className="text-xs text-muted-foreground line-clamp-3 group-hover:text-foreground transition-colors">
        {r.excerpt}
      </p>
      <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground font-mono">
        <span>{formatRelative(r.ts)}</span>
        <span className="inline-flex items-center gap-1 text-primary opacity-0 group-hover:opacity-100 transition-opacity">
          打开 <ArrowRight className="h-3 w-3" />
        </span>
      </div>
    </Link>
  )
}
