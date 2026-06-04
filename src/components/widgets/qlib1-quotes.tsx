import { useQuery } from '@tanstack/react-query'
import { TrendingUp, TrendingDown } from 'lucide-react'
import { secureFetch } from '@/lib/secure-fetch'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import type { ModuleManifest } from '@/types/manifest'

interface Quote {
  symbol: string
  name?: string
  price: number
  change_pct: number
}

export function Qlib1Quotes({ manifest }: { manifest: ModuleManifest }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['qlib1-quotes', manifest.id],
    queryFn: () => secureFetch<{ items: Quote[] }>(`/api/v1/modules/${manifest.id}/data`),
    refetchInterval: 30_000,
  })
  if (isLoading) {
    return (
      <div className="space-y-1.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-5" />
        ))}
      </div>
    )
  }
  if (error) {
    return <EmptyState title="Qlib1 不可达" description={(error as Error).message} />
  }
  const items = data?.items ?? []
  if (items.length === 0) {
    return <EmptyState title="无报价" />
  }
  return (
    <div className="overflow-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-muted-foreground text-left">
            <th className="py-1">Symbol</th>
            <th className="py-1 text-right">Price</th>
            <th className="py-1 text-right">Δ%</th>
          </tr>
        </thead>
        <tbody>
          {items.slice(0, 10).map((q) => (
            <tr key={q.symbol} className="border-t border-border/40">
              <td className="py-1 font-mono">{q.symbol}</td>
              <td className="py-1 text-right font-mono tabular">{q.price.toFixed(2)}</td>
              <td
                className={`py-1 text-right font-mono tabular ${
                  q.change_pct >= 0 ? 'text-success' : 'text-destructive'
                }`}
              >
                <span className="inline-flex items-center gap-1">
                  {q.change_pct >= 0 ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {q.change_pct.toFixed(2)}%
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
