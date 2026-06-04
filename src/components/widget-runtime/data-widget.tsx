import { useQuery } from '@tanstack/react-query'
import { Loader2, AlertCircle, Inbox } from 'lucide-react'
import { secureFetch } from '@/lib/secure-fetch'
import type { ModuleManifest } from '@/types/manifest'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { resolveWidget } from '@/components/widget-runtime/registry'

/**
 * DataWidget — generic JSON fetcher.
 *
 * v1 lets the manifest's `config.renderer` hint at which built-in
 * renderer to use:
 *   - "kv"      : key/value list
 *   - "table"   : object[] → table
 *   - "stat"    : { value, label, delta? }
 *   - "markdown": { content } or string body
 *   - "default" : JSON pretty-printer
 */
export function DataWidget({ manifest }: { manifest: ModuleManifest }) {
  const { data, isLoading, error, dataUpdatedAt, isFetching } = useQuery({
    queryKey: ['module-data', manifest.id],
    queryFn: () => secureFetch<unknown>(`/api/v1/modules/${manifest.id}/data`),
    refetchInterval: parseRefreshMs(manifest.refresh),
  })

  const Custom = resolveWidget(manifest.id)
  if (Custom) {
    return (
      <div className="h-full">
        <Custom manifest={manifest} />
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    )
  }
  if (error) {
    return (
      <EmptyState
        icon={<AlertCircle className="h-5 w-5" />}
        title="上游不可达"
        description={(error as Error).message}
      />
    )
  }
  const renderer = (manifest.config?.renderer as string) ?? guessRenderer(data)
  return (
    <div className="h-full overflow-auto text-sm" data-updated={dataUpdatedAt}>
      {isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
      {renderer === 'kv' && <KV data={data} />}
      {renderer === 'table' && <Table data={data} />}
      {renderer === 'stat' && <Stat data={data} />}
      {renderer === 'markdown' && <Markdown data={data} />}
      {renderer === 'default' && <Default data={data} />}
    </div>
  )
}

function KV({ data }: { data: unknown }) {
  const obj = asObject(data)
  if (!obj) return <Default data={data} />
  return (
    <ul className="space-y-1.5">
      {Object.entries(obj).map(([k, v]) => (
        <li key={k} className="flex items-baseline gap-3 border-b border-border/40 pb-1.5 last:border-0">
          <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground w-24 shrink-0 truncate">
            {k}
          </span>
          <span className="font-mono tabular truncate">{format(v)}</span>
        </li>
      ))}
    </ul>
  )
}

function Table({ data }: { data: unknown }) {
  const arr = Array.isArray(data) ? data : asObject(data)?.items
  if (!Array.isArray(arr) || arr.length === 0) return <EmptyState icon={<Inbox className="h-5 w-5" />} title="暂无数据" />
  const cols = Object.keys(arr[0] ?? {}).slice(0, 6)
  return (
    <div className="overflow-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {cols.map((c) => (
              <th key={c} className="text-left font-medium py-1 pr-3">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {arr.slice(0, 50).map((row, i) => (
            <tr key={i} className="border-t border-border/40">
              {cols.map((c) => (
                <td key={c} className="py-1 pr-3 font-mono tabular">
                  {format((row as any)[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Stat({ data }: { data: unknown }) {
  const obj = asObject(data)
  if (!obj) return <Default data={data} />
  return (
    <div className="h-full flex flex-col items-start justify-center gap-1">
      <div className="text-3xl font-bold font-mono tabular tracking-tight">
        {format(obj.value ?? obj.Value ?? '—')}
      </div>
      <div className="text-xs text-muted-foreground">{String(obj.label ?? obj.Label ?? '')}</div>
      {obj.delta != null && (
        <div
          className={`text-xs font-mono ${Number(obj.delta) >= 0 ? 'text-success' : 'text-destructive'}`}
        >
          {Number(obj.delta) >= 0 ? '▲' : '▼'} {Math.abs(Number(obj.delta))}%
        </div>
      )}
    </div>
  )
}

function Markdown({ data }: { data: unknown }) {
  let s = ''
  if (typeof data === 'string') s = data
  else if (asObject(data)?.content) s = String(asObject(data)!.content)
  return (
    <pre className="text-xs whitespace-pre-wrap font-mono leading-relaxed text-foreground/90">
      {s || '—'}
    </pre>
  )
}

function Default({ data }: { data: unknown }) {
  return (
    <pre className="text-xs font-mono text-foreground/90 whitespace-pre-wrap break-words">
      {JSON.stringify(data, null, 2)}
    </pre>
  )
}

function asObject(d: unknown): Record<string, unknown> | null {
  return d && typeof d === 'object' && !Array.isArray(d) ? (d as any) : null
}
function format(v: unknown): string {
  if (v == null) return '—'
  if (typeof v === 'number') {
    if (Number.isInteger(v)) return v.toLocaleString()
    return v.toFixed(4)
  }
  if (typeof v === 'string') return v
  if (typeof v === 'boolean') return v ? '✓' : '✗'
  return JSON.stringify(v)
}
function guessRenderer(d: unknown): string {
  if (Array.isArray(d)) return 'table'
  const o = asObject(d)
  if (o && (o.value != null || o.Value != null)) return 'stat'
  if (o && (o.content != null)) return 'markdown'
  return 'kv'
}
function parseRefreshMs(s: string): number {
  const m = s.match(/^(\d+)(s|m|h)$/)
  if (!m) return 60_000
  const n = Number(m[1])
  return m[2] === 's' ? n * 1000 : m[2] === 'm' ? n * 60_000 : n * 3_600_000
}
