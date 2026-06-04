import { ReactNode } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { RefreshCw, Maximize2, MoreHorizontal, Copy, ExternalLink, Eye } from 'lucide-react'
import { cn, formatRelative } from '@/lib/utils'
import type { ModuleManifest } from '@/types/manifest'
import { useEffect, useRef, useState } from 'react'
import { useInViewport } from '@/hooks/use-in-viewport'

interface WidgetFrameProps {
  manifest: ModuleManifest
  children: ReactNode
  loading?: boolean
  error?: string | null
  lastUpdated?: number
  onRefresh?: () => void
  rightSlot?: ReactNode
  onFocus?: () => void
  className?: string
  statusBadge?: { tone: 'success' | 'warning' | 'destructive' | 'info' | 'muted'; label: string }
  /**
   * Round-3 audit H8 — defer rendering of `children` until the
   * widget scrolls into (or near) the viewport.  Useful for
   * data-widgets that would otherwise spin up parallel fetches
   * the moment the page mounts, even when they're behind a tab
   * the user hasn't opened.  The header still renders so the
   * user sees the widget card with a "wait" hint.
   */
  deferUntilVisible?: boolean
}

export function WidgetFrame({
  manifest,
  children,
  loading,
  error,
  lastUpdated,
  onRefresh,
  rightSlot,
  onFocus,
  className,
  statusBadge,
  deferUntilVisible = false,
}: WidgetFrameProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const [viewportRef, inView] = useInViewport<HTMLDivElement>({
    rootMargin: '300px',
    disabled: !deferUntilVisible,
  })

  // B5 (P2) — close the dropdown on outside click / Escape.  The
  // button is a real <button>, but previously the menu had no
  // rendered items, so clicks were dead-ends.  We now expose the
  // two most-common widget-level actions: copy the module id and
  // jump to the manifest source (when an `endpoint` URL is present).
  useEffect(() => {
    if (!menuOpen) return
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const copyId = () => {
    void navigator.clipboard.writeText(manifest.id)
    setMenuOpen(false)
  }
  const openSource = () => {
    if (manifest.endpoint) window.open(manifest.endpoint, '_blank', 'noopener,noreferrer')
    setMenuOpen(false)
  }

  return (
    <Card
      ref={viewportRef}
      className={cn(
        'h-full w-full overflow-visible flex flex-col group',
        'border-border/80 hover:border-primary/30 transition-colors',
        className,
      )}
    >
      <CardHeader className="flex flex-row items-start justify-between gap-2 py-2.5 px-3 border-b border-border/60">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg leading-none shrink-0">{manifest.icon}</span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold truncate">{manifest.name}</h3>
              {statusBadge && (
                <Badge tone={statusBadge.tone} className="ml-1">
                  {statusBadge.label}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2 text-[10px] text-muted-foreground font-mono">
              <span className="uppercase tracking-wider">{manifest.type}</span>
              <span>·</span>
              <span>{manifest.id}</span>
              {lastUpdated && (
                <>
                  <span>·</span>
                  <span className="tabular">{formatRelative(lastUpdated)}</span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-0.5" ref={menuRef}>
          {rightSlot}
          {onRefresh && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="刷新"
              onClick={onRefresh}
              className={cn(loading && 'animate-spin')}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          )}
          {onFocus && (
            <Button size="icon-sm" variant="ghost" aria-label="聚焦" onClick={onFocus}>
              <Maximize2 className="h-3.5 w-3.5" />
            </Button>
          )}
          <div className="relative">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="更多"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((m) => !m)}
              className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </Button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1 z-20 min-w-[10rem] rounded-md border border-border bg-popover text-popover-foreground shadow-md p-1 text-xs"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={copyId}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-accent"
                >
                  <Copy className="h-3.5 w-3.5" />
                  复制模块 ID
                </button>
                {manifest.endpoint && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={openSource}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-accent"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    打开数据源
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 p-3 overflow-hidden">
        {deferUntilVisible && !inView ? (
          <div className="h-full w-full grid place-items-center text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <Eye className="h-3.5 w-3.5" />
              滚动到此处时加载…
            </div>
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  )
}
