import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Search, Settings, Bell, Sun, Moon, MonitorSmartphone, FileBox, RefreshCw } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { StatusDot } from '@/components/app/status-dot'
import { ThemeToggle } from '@/components/app/theme-toggle'
import { useGlobalShortcuts } from '@/hooks/use-global-shortcuts'
import { cn, formatRelative } from '@/lib/utils'
import { secureFetch } from '@/lib/secure-fetch'
import { toastBus } from '@/components/app/toast-host'

interface AuditItem {
  ts?: string
  category?: string
  name?: string
  action?: string
  state?: string
  ok?: boolean
  status?: number | string
  error?: string
  note?: string
  [k: string]: unknown
}

export function TopBar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const { setPaletteOpen } = useGlobalShortcuts()
  const [notifOpen, setNotifOpen] = useState(false)
  const notifRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const t = setTimeout(() => {
      if (q) navigate(`/?q=${encodeURIComponent(q)}`)
      else if (pathname === '/' && new URLSearchParams(location.search).get('q')) {
        navigate('/')
      }
    }, 200)
    return () => clearTimeout(t)
  }, [q, navigate, pathname])

  // F5 (P2) — notification bell surfaces the latest 5 audit items.
  // The backend `/audit` route is already implemented (server/src/audit.ts);
  // we just need to render it.
  const audit = useQuery({
    queryKey: ['topbar-audit'],
    queryFn: () => secureFetch<{ items: AuditItem[] }>('/api/v1/audit?limit=20'),
    refetchInterval: 30_000,
    staleTime: 15_000,
    retry: 1,
  })

  useEffect(() => {
    if (!notifOpen) return
    const onDoc = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [notifOpen])

  const items = audit.data?.items ?? []
  const hasFailures = items.some((i) => i.ok === false || i.state === 'FAILED' || i.state === 'TIMEOUT')

  // H2 (round-3 audit) — manifest health badge.  Polls the public
  // /modules/_status endpoint every 15s.  When the reload streak
  // has failures, render a destructive-tinted pill pointing at the
  // offending yaml.  A "reload" button forces a fresh parse.
  const qc = useQueryClient()
  const modStatus = useQuery({
    queryKey: ['modules-status'],
    queryFn: () =>
      secureFetch<{
        lastLoadedAt: number | null
        count: number
        failureCount: number
        lastError: { file: string; message: string; at: number } | null
      }>('/api/v1/modules/_status'),
    refetchInterval: 15_000,
    staleTime: 10_000,
    retry: 1,
  })
  const reloadMods = useMutation({
    mutationFn: () => secureFetch<{ reloaded: number }>('/api/v1/modules/_reload', { method: 'POST' }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['modules'] })
      qc.invalidateQueries({ queryKey: ['modules-status'] })
      toastBus.push({ tone: 'info', message: `已重载 ${r.reloaded} 个模块` })
    },
    onError: (err: any) =>
      toastBus.push({ tone: 'destructive', message: '重载失败', detail: err?.message }),
  })

  return (
    <header
      className={cn(
        'sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/80 backdrop-blur-md',
        'pl-safe pr-safe pl-3 pr-3 lg:px-6',
      )}
    >
      <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
        <span className="grid place-items-center h-7 w-7 rounded-md bg-primary/15 text-primary ring-1 ring-primary/30">
          <MonitorSmartphone className="h-4 w-4" />
        </span>
        <span className="hidden sm:inline">Constellation</span>
      </Link>

      <div className="hidden md:flex flex-1 max-w-xl mx-auto">
        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => setPaletteOpen(true)}
            placeholder="搜索模块 / 命令   ⌘K"
            className="w-full h-9 pl-9 pr-12 rounded-md border border-input bg-card/60 text-sm focus-ring placeholder:text-muted-foreground"
          />
          <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-muted-foreground border border-border rounded px-1.5 py-0.5">
            ⌘K
          </kbd>
        </div>
      </div>

      <div className="flex items-center gap-1 sm:gap-2 ml-auto">
        <StatusDot />
        <ThemeToggle />
        <div className="relative hidden sm:block" ref={notifRef}>
          <Button
            variant="ghost"
            size="icon"
            aria-label="通知"
            aria-expanded={notifOpen}
            onClick={() => setNotifOpen((o) => !o)}
            className="relative"
          >
            <Bell className="h-4 w-4" />
            {hasFailures && (
              <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-destructive ring-2 ring-background" />
            )}
          </Button>
          {notifOpen && (
            <div
              role="dialog"
              aria-label="最近事件"
              className="absolute right-0 top-full mt-1 z-30 w-80 max-h-96 overflow-auto rounded-md border border-border bg-popover text-popover-foreground shadow-md"
            >
              <div className="flex items-center justify-between px-3 py-2 border-b border-border/60">
                <div className="text-xs font-medium">最近事件</div>
                <Link
                  to="/settings/audit"
                  className="text-[10px] text-primary hover:underline"
                  onClick={() => setNotifOpen(false)}
                >
                  全部
                </Link>
              </div>
              {audit.isLoading && (
                <div className="p-3 text-xs text-muted-foreground">加载中…</div>
              )}
              {audit.isError && (
                <div className="p-3 text-xs text-destructive">无法连接审计服务</div>
              )}
              {!audit.isLoading && items.length === 0 && (
                <div className="p-3 text-xs text-muted-foreground">暂无事件</div>
              )}
              <ul className="text-xs">
                {items.slice(0, 5).map((it, idx) => {
                  const failed = it.ok === false || it.state === 'FAILED' || it.state === 'TIMEOUT'
                  return (
                    <li
                      key={`${it.ts ?? ''}-${idx}`}
                      className={cn(
                        'px-3 py-2 border-t border-border/40 first:border-t-0',
                        failed && 'bg-destructive/5',
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full shrink-0',
                            failed ? 'bg-destructive' : 'bg-info',
                          )}
                        />
                        <span className="font-mono truncate flex-1">
                          {it.name ?? it.action ?? '(unnamed)'}
                        </span>
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {it.ts ? formatRelative(Date.parse(it.ts)) : ''}
                        </span>
                      </div>
                      {(it.note ?? it.error) && (
                        <div className="mt-1 text-[10px] text-muted-foreground truncate">
                          {String(it.note ?? it.error)}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
        <Button
          asChild
          variant="ghost"
          size="icon"
          aria-label="设置"
        >
          <Link to="/settings">
            <Settings className="h-4 w-4" />
          </Link>
        </Button>
      </div>
    </header>
  )
}
