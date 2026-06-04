import { useMemo, useState } from 'react'
import { useModuleStore } from '@/stores/module-store'
import { ResponsiveGrid } from '@/components/shell/responsive-grid'
import { WidgetRenderer } from '@/components/widget-runtime/widget-renderer'
import { EmptyState } from '@/components/ui/empty-state'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useLayoutStore } from '@/stores/layout-store'
import { GripVertical, EyeOff, RotateCcw, Download, Upload } from 'lucide-react'
import { downloadJSON } from '@/lib/utils'
import { toastBus } from '@/components/app/toast-host'
import { useBreakpoint } from '@/lib/breakpoint'
import { cn } from '@/lib/utils'

export function DashboardPage() {
  const { modules } = useModuleStore()
  const { hidden, toggleHidden, reset, export: exportLayouts, import: importLayout } = useLayoutStore()
  const [editing, setEditing] = useState(false)
  const [params] = useSearchParams()
  const focus = params.get('focus')
  const q = params.get('q')?.toLowerCase() ?? ''
  const bp = useBreakpoint()

  const filtered = useMemo(() => {
    let list = modules
    if (hidden.length) list = list.filter((m) => !hidden.includes(m.id))
    if (q) list = list.filter((m) => m.name.toLowerCase().includes(q) || m.id.includes(q))
    return list
  }, [modules, hidden, q])

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <h1 className="text-xl font-semibold tracking-tight">仪表盘</h1>
        <span className="text-xs text-muted-foreground font-mono">
          {filtered.length} / {modules.length} modules
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" variant={editing ? 'default' : 'ghost'} onClick={() => setEditing((e) => !e)}>
            <GripVertical className="h-3.5 w-3.5 mr-1" />
            {editing ? '完成编辑' : '编辑布局'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => downloadJSON('constellation-layout.json', exportLayouts())}>
            <Download className="h-3.5 w-3.5 mr-1" /> 导出
          </Button>
          <label className="cursor-pointer">
            <input
              type="file"
              accept="application/json"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                try {
                  const data = JSON.parse(await f.text())
                  importLayout(data)
                  toastBus.push({ tone: 'success', message: '布局已导入' })
                } catch (err) {
                  toastBus.push({ tone: 'destructive', message: '导入失败', detail: (err as Error).message })
                }
              }}
            />
            <span className="inline-flex items-center h-8 px-3 text-xs rounded-md hover:bg-accent">
              <Upload className="h-3.5 w-3.5 mr-1" /> 导入
            </span>
          </label>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              reset()
              toastBus.push({ tone: 'info', message: '布局已重置' })
            }}
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1" /> 重置
          </Button>
        </div>
      </div>

      {focus && (
        <div className="text-xs text-muted-foreground">
          聚焦于 <code className="font-mono">{focus}</code>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-6">
          <EmptyState
            title="没有可显示的模块"
            description="把 yaml 文件放进 modules/ 目录，或者取消隐藏。"
            action={
              <Button size="sm" variant="ghost" onClick={() => reset()}>
                显示全部
              </Button>
            }
          />
        </div>
      ) : (
        <div className={cn(bp !== 'desktop' && 'pointer-events-auto')}>
          <ResponsiveGrid editable={editing}>{(id) => <WidgetRenderer id={id} />}</ResponsiveGrid>
        </div>
      )}

      {editing && (
        <div className="rounded-md border border-border bg-card/60 p-3 text-xs text-muted-foreground">
          <div className="font-medium text-foreground mb-1">编辑模式</div>
          <ul className="space-y-1">
            {modules
              .filter((m) => !hidden.includes(m.id))
              .map((m) => (
                <li key={m.id} className="flex items-center gap-2">
                  <span className="font-mono text-[10px]">{m.icon}</span>
                  <span className="flex-1">{m.name}</span>
                  <button
                    onClick={() => toggleHidden(m.id)}
                    className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
                  >
                    <EyeOff className="h-3.5 w-3.5" /> 隐藏
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}

      {hidden.length > 0 && !editing && (
        <div className="rounded-md border border-dashed border-border p-3">
          <div className="text-xs text-muted-foreground mb-2">已隐藏 {hidden.length} 个模块</div>
          <div className="flex flex-wrap gap-1.5">
            {hidden.map((id) => {
              const m = modules.find((x) => x.id === id)
              if (!m) return null
              return (
                <button
                  key={id}
                  onClick={() => toggleHidden(id)}
                  className="text-xs px-2 py-1 rounded-md border border-border bg-card hover:bg-accent"
                >
                  {m.icon} {m.name}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
