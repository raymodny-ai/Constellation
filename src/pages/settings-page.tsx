import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Shield, KeyRound, Database, Download, Trash2, Sun, Moon, Monitor, Info } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useThemeStore } from '@/stores/theme-store'
import { useAuthStore } from '@/stores/auth-store'
import { useLayoutStore } from '@/stores/layout-store'
import { secureFetch } from '@/lib/secure-fetch'
import { downloadJSON } from '@/lib/utils'
import { toastBus } from '@/components/app/toast-host'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

export function SettingsPage() {
  const qc = useQueryClient()
  const { mode, setMode } = useThemeStore()
  const { token, setToken, clear } = useAuthStore()
  const { export: exportLayout, reset: resetLayout, import: importLayout } = useLayoutStore()
  const [newToken, setNewToken] = useState('')

  const audit = useQuery({
    queryKey: ['audit'],
    queryFn: () => secureFetch<{ items: { ts: string; category: string; name: string; action?: string }[] }>(
      '/api/v1/audit?limit=20',
    ),
    refetchInterval: 15_000,
  })

  return (
    <div className="space-y-4 max-w-4xl">
      <h1 className="text-xl font-semibold tracking-tight">设置</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sun className="h-4 w-4" /> 主题
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-1 p-1 rounded-md border border-border bg-card/40 w-fit">
              {[
                { v: 'light' as const, icon: Sun, label: '亮' },
                { v: 'dark' as const, icon: Moon, label: '暗' },
                { v: 'system' as const, icon: Monitor, label: '系统' },
              ].map((m) => (
                <button
                  key={m.v}
                  onClick={() => setMode(m.v)}
                  className={cn(
                    'h-8 px-3 rounded text-xs flex items-center gap-1.5 transition-colors',
                    mode === m.v ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <m.icon className="h-3.5 w-3.5" /> {m.label}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Shield className="h-4 w-4" /> API Token
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-xs text-muted-foreground">
              当前 Token 存储于 <code className="font-mono">localStorage</code>，不会上传到任何远端。
            </p>
            <div className="text-xs font-mono break-all text-muted-foreground line-clamp-2">
              {token ? token : '— 尚未设置 —'}
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  clear()
                  toastBus.push({ tone: 'info', message: '已清除本地 token' })
                }}
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" /> 清除
              </Button>
              <span className="text-[10px] text-muted-foreground">
                轮换请到服务端运行（v1 不在 UI 内做 token 轮换，避免 XSS 偷走）
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Database className="h-4 w-4" /> 布局
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-xs text-muted-foreground">
              布局按 <strong>桌面 / 平板 / 移动</strong> 三端隔离保存（分析报告 §5）。
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <Button size="sm" variant="ghost" onClick={() => downloadJSON('constellation-layout.json', exportLayout())}>
                <Download className="h-3.5 w-3.5 mr-1" /> 导出
              </Button>
              <label className="cursor-pointer inline-flex items-center h-8 px-3 text-xs rounded-md hover:bg-accent">
                <input
                  type="file"
                  accept="application/json"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    try {
                      importLayout(JSON.parse(await f.text()))
                      toastBus.push({ tone: 'success', message: '布局已导入' })
                    } catch (err) {
                      toastBus.push({ tone: 'destructive', message: '导入失败', detail: (err as Error).message })
                    }
                  }}
                />
                导入…
              </label>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  resetLayout()
                  toastBus.push({ tone: 'info', message: '布局已重置' })
                }}
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" /> 重置
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4" /> 密钥
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground mb-2">
              所有 .env.secrets 中的 Key 都通过统一面板管理，5 个内置测活端点 + 自动备份 + 一键回滚。
            </p>
            <Button asChild size="sm" variant="default">
              <Link to="/settings/secrets">打开密钥面板</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Info className="h-4 w-4" /> 最近审计
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="text-xs space-y-1 max-h-72 overflow-auto">
            {(audit.data?.items ?? []).map((l, i) => (
              <li key={i} className="flex items-center gap-2 border-b border-border/40 pb-1.5 last:border-0">
                <Badge tone={l.category === 'secrets' ? 'warning' : 'info'}>{l.category}</Badge>
                <span className="font-mono">{l.action ?? l.name}</span>
                <span className="text-muted-foreground font-mono text-[10px] ml-auto">
                  {new Date(l.ts).toLocaleString()}
                </span>
              </li>
            ))}
            {(audit.data?.items ?? []).length === 0 && (
              <li className="text-muted-foreground text-center py-4">暂无审计记录</li>
            )}
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
