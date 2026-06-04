/**
 * Audit page — round-3 audit H6.
 *
 * Filterable, exportable view over `/api/v1/audit`.  Server-side
 * filtering (category / name / action / from / to); client-side
 * sorting and CSV/JSONL download via the same endpoint with a
 * `format=` query.
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Filter, X } from 'lucide-react'
import { secureFetch } from '@/lib/secure-fetch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/empty-state'
import { toastBus } from '@/components/app/toast-host'
import { formatRelative, cn } from '@/lib/utils'

interface AuditLine {
  ts?: string
  category?: string
  name?: string
  action?: string
  ok?: boolean
  status?: number | string
  ms?: number
  note?: string
  error?: string
  old_fp?: string
  new_fp?: string
  backup?: string
  restored_from?: string
  user_token_fingerprint?: string
  state?: string
  [k: string]: unknown
}

const CATEGORIES = ['all', 'actions', 'secrets'] as const
const ACTIONS = [
  '',
  'rotate',
  'test',
  'rollback',
  'run',
  'complete',
  'fail',
  'timeout',
  'rotate_token',
] as const

export function AuditPage() {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('all')
  const [name, setName] = useState('')
  const [action, setAction] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [limit, setLimit] = useState(500)

  const qs = useMemo(() => {
    const p = new URLSearchParams()
    if (category !== 'all') p.set('category', category)
    if (name) p.set('name', name)
    if (action) p.set('action', action)
    if (from) p.set('from', new Date(from).toISOString())
    if (to) p.set('to', new Date(to).toISOString())
    p.set('limit', String(limit))
    return p.toString()
  }, [category, name, action, from, to, limit])

  const audit = useQuery({
    queryKey: ['audit-page', qs],
    queryFn: () => secureFetch<{ items: AuditLine[]; total: number; retention_days: number }>(
      `/api/v1/audit?${qs}`,
    ),
    refetchInterval: 15_000,
  })

  const items = audit.data?.items ?? []
  const retention = audit.data?.retention_days ?? 90

  function exportNow(fmt: 'csv' | 'jsonl') {
    const url = `/api/v1/audit?${qs}&format=${fmt}`
    // secureFetch adds the Bearer token; for downloads we build a hidden
    // <a download> using a one-shot XHR so the token still rides along.
    const token = localStorage.getItem('constellation:token') ?? ''
    fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.blob()
      })
      .then((blob) => {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = `audit.${fmt}`
        document.body.appendChild(a)
        a.click()
        a.remove()
        URL.revokeObjectURL(a.href)
        toastBus.push({ tone: 'success', message: `已导出 ${fmt.toUpperCase()}` })
      })
      .catch((err) => {
        toastBus.push({ tone: 'destructive', message: '导出失败', detail: (err as Error).message })
      })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">审计日志</h1>
          <p className="text-xs text-muted-foreground">
            最近 {retention} 天保留 · 显示前 {limit} 条
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => exportNow('csv')}>
            <Download className="h-3.5 w-3.5 mr-1" /> CSV
          </Button>
          <Button size="sm" variant="ghost" onClick={() => exportNow('jsonl')}>
            <Download className="h-3.5 w-3.5 mr-1" /> JSONL
          </Button>
        </div>
      </div>

      <div className="rounded-md border border-border p-3 flex flex-wrap items-end gap-2">
        <div>
          <div className="text-[10px] text-muted-foreground mb-1">Category</div>
          <select
            className="h-8 rounded-md border border-input bg-card/60 text-xs px-2"
            value={category}
            onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground mb-1">Name</div>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="binance-spot / BINANCE_KEY"
            className="h-8 w-40 font-mono text-xs"
          />
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground mb-1">Action</div>
          <select
            className="h-8 rounded-md border border-input bg-card/60 text-xs px-2"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          >
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a || '(any)'}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground mb-1">From</div>
          <Input
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="h-8 w-44 text-xs"
          />
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground mb-1">To</div>
          <Input
            type="datetime-local"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="h-8 w-44 text-xs"
          />
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground mb-1">Limit</div>
          <select
            className="h-8 rounded-md border border-input bg-card/60 text-xs px-2"
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          >
            {[100, 500, 1000, 5000].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setName('')
            setAction('')
            setFrom('')
            setTo('')
            setCategory('all')
          }}
        >
          <X className="h-3.5 w-3.5 mr-1" /> 清除
        </Button>
        <div className="ml-auto text-[10px] text-muted-foreground flex items-center gap-1">
          <Filter className="h-3 w-3" />
          {items.length} 条命中
        </div>
      </div>

      {audit.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      )}

      {!audit.isLoading && items.length === 0 && (
        <EmptyState
          icon={<Filter className="h-5 w-5" />}
          title="无审计事件"
          description="调整过滤条件，或检查 CONSTELLATION_AUDIT_DAYS。"
        />
      )}

      <div className="rounded-md border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="text-left px-3 py-2 font-medium">时间</th>
              <th className="text-left px-3 py-2 font-medium">Category</th>
              <th className="text-left px-3 py-2 font-medium">Name</th>
              <th className="text-left px-3 py-2 font-medium">Action</th>
              <th className="text-left px-3 py-2 font-medium">Detail</th>
              <th className="text-left px-3 py-2 font-medium">Token FP</th>
            </tr>
          </thead>
          <tbody>
            {items.map((l, idx) => {
              const failed = l.ok === false || l.state === 'FAILED' || l.state === 'TIMEOUT'
              return (
                <tr
                  key={`${l.ts ?? ''}-${idx}`}
                  className={cn(
                    'border-t border-border/60 align-top',
                    failed ? 'bg-destructive/5' : 'hover:bg-accent/30',
                  )}
                >
                  <td className="px-3 py-2 text-xs font-mono text-muted-foreground">
                    {l.ts ? formatRelative(Date.parse(l.ts)) : '—'}
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone="muted">{l.category ?? '—'}</Badge>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{l.name ?? '—'}</td>
                  <td className="px-3 py-2 text-xs">
                    {l.action ?? '—'}
                    {l.ms != null && (
                      <span className="ml-1 text-muted-foreground">· {l.ms}ms</span>
                    )}
                    {l.status != null && (
                      <span className="ml-1 text-muted-foreground">· {String(l.status)}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground break-all max-w-md">
                    {l.note ?? l.error}
                    {l.old_fp && l.new_fp && (
                      <div className="font-mono mt-0.5">
                        {l.old_fp} → {l.new_fp}
                      </div>
                    )}
                    {l.backup && <div className="mt-0.5">backup: {l.backup}</div>}
                    {l.restored_from && <div className="mt-0.5">restored: {l.restored_from}</div>}
                  </td>
                  <td className="px-3 py-2 text-[10px] font-mono text-muted-foreground">
                    {l.user_token_fingerprint ? l.user_token_fingerprint.slice(0, 12) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
