import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, RefreshCw, History, Power, Undo2, Eye, EyeOff } from 'lucide-react'
import { secureFetch } from '@/lib/secure-fetch'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { useSecretsStore } from '@/stores/secrets-store'
import { toastBus } from '@/components/app/toast-host'
import { Skeleton } from '@/components/ui/skeleton'
import { formatRelative, cn } from '@/lib/utils'
import type { SecretItem, SecretBackup } from '@/types/manifest'

export function SecretsTable() {
  const qc = useQueryClient()
  const { setSecrets, markTested, dependencyGraph, lastTested } = useSecretsStore()
  const secrets = useQuery({
    queryKey: ['secrets'],
    queryFn: async () => {
      const r = await secureFetch<{ items: SecretItem[] }>('/api/v1/secrets')
      setSecrets(r.items)
      return r
    },
  })
  const backups = useQuery({
    queryKey: ['secrets-backups'],
    queryFn: () =>
      secureFetch<{ backups: SecretBackup[]; count: number; cap: number }>(
        '/api/v1/secrets/backups',
      ),
  })
  const [rotateName, setRotateName] = useState<string | null>(null)
  const [rollbackName, setRollbackName] = useState<string | null>(null)
  // F6 (P2) — History button now opens a real audit dialog instead
  // of invalidating a non-existent query.
  const [historyName, setHistoryName] = useState<string | null>(null)

  if (secrets.isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
    )
  }
  const items = secrets.data?.items ?? []

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="text-left px-3 py-2 font-medium">Name</th>
              <th className="text-left px-3 py-2 font-medium">Fingerprint</th>
              <th className="text-left px-3 py-2 font-medium">Used By</th>
              <th className="text-left px-3 py-2 font-medium">Last Tested</th>
              <th className="text-left px-3 py-2 font-medium">Status</th>
              <th className="text-right px-3 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((s) => {
              const usedBy = dependencyGraph[s.name] ?? []
              const tested = lastTested[s.name]
              const tone = tested?.ok === true ? 'success' : tested?.ok === false ? 'destructive' : 'muted'
              const label = tested?.ok === true ? 'tested' : tested?.ok === false ? 'failing' : 'untested'
              return (
                <tr key={s.name} className="border-t border-border/60 hover:bg-accent/30">
                  <td className="px-3 py-2 font-mono text-xs">{s.name}</td>
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                    {s.fingerprint}
                    <span className="ml-2 text-[10px] text-muted-foreground/60">#{s.sha256_short}</span>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {usedBy.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {usedBy.map((id) => (
                          <Badge key={id} tone="info">
                            {id}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground font-mono">
                    {tested ? formatRelative(tested.ts) : '—'}
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={tone as any}>{label}</Badge>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Test"
                        onClick={async () => {
                          try {
                            const r = await secureFetch<{ ok: boolean; note?: string; status: number | string; ms: number }>(
                              `/api/v1/secrets/${s.name}/test`,
                              { method: 'POST' },
                            )
                            markTested(s.name, r.ok, r.note)
                            toastBus.push({
                              tone: r.ok ? 'success' : 'destructive',
                              message: r.ok ? `${s.name} 测试通过` : `${s.name} 测试失败`,
                              detail: r.note,
                            })
                          } catch (err) {
                            markTested(s.name, false, (err as Error).message)
                            toastBus.push({
                              tone: 'destructive',
                              message: `${s.name} 测活异常`,
                              detail: (err as Error).message,
                            })
                          }
                        }}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Rotate"
                        onClick={() => setRotateName(s.name)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="History"
                        onClick={() => setHistoryName(s.name)}
                      >
                        <History className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              )
            })}
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6">
                  <EmptyState
                    icon={<KeyRound className="h-5 w-5" />}
                    title="没有可识别的密钥"
                    description="请检查 SECRETS_FILE 路径与权限。"
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <RotateModal
        name={rotateName}
        onClose={() => setRotateName(null)}
        onDone={() => {
          setRotateName(null)
          qc.invalidateQueries({ queryKey: ['secrets'] })
          qc.invalidateQueries({ queryKey: ['secrets-backups'] })
        }}
      />

      <RollbackDialog
        name={rollbackName}
        backups={backups.data?.backups ?? []}
        onClose={() => setRollbackName(null)}
        onDone={() => {
          setRollbackName(null)
          qc.invalidateQueries({ queryKey: ['secrets'] })
        }}
      />

      <HistoryDialog name={historyName} onClose={() => setHistoryName(null)} />

      <div className="rounded-md border border-border p-3">
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-medium">
            备份{' '}
            <span className="text-xs text-muted-foreground font-mono">
              {backups.data?.count ?? 0} / {backups.data?.cap ?? '–'}
            </span>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setRollbackName('__pick__')}>
            <Undo2 className="h-3.5 w-3.5 mr-1" /> 回滚…
          </Button>
        </div>
        <ul className="text-xs font-mono space-y-1">
          {(backups.data?.backups ?? []).slice(0, 6).map((b) => (
            <li key={b.name} className="flex items-center gap-2 text-muted-foreground">
              <span className="flex-1 truncate">{b.name}</span>
              <span>{(b.size / 1024).toFixed(1)} kB</span>
              <span>{formatRelative(b.ts)}</span>
            </li>
          ))}
          {(backups.data?.backups ?? []).length === 0 && (
            <li className="text-muted-foreground">尚无备份</li>
          )}
        </ul>
      </div>
    </div>
  )
}

function RotateModal({
  name,
  onClose,
  onDone,
}: {
  name: string | null
  onClose: () => void
  onDone: () => void
}) {
  const [value, setValue] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const valid = value.length > 0 && value === confirm

  return (
    <Dialog
      open={!!name}
      onOpenChange={(o) => {
        if (!o) {
          setValue('')
          setConfirm('')
          onClose()
        }
      }}
      title={
        <span className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4 text-primary" />
          轮换密钥 {name}
        </span>
      }
      description="粘贴新值并二次确认。提交后会自动备份当前 .env.secrets，chmod 600，原解析失败则回滚。"
    >
      <div className="space-y-3">
        <div className="relative">
          <Input
            type={show ? 'text' : 'password'}
            autoFocus
            placeholder="新值"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="font-mono pr-9"
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
            aria-label="toggle visibility"
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <Input
          type={show ? 'text' : 'password'}
          placeholder="再次输入新值"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={cn('font-mono', value && confirm && value !== confirm && 'border-destructive')}
        />
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button
            disabled={!valid || submitting}
            onClick={async () => {
              if (!name) return
              setSubmitting(true)
              try {
                const r = await secureFetch<{ ok: boolean; fingerprint: string; backup: string }>(
                  `/api/v1/secrets/${name}/rotate`,
                  { method: 'POST', json: { value, confirm } },
                )
                toastBus.push({ tone: 'success', message: `${name} 已轮换`, detail: r.fingerprint })
                onDone()
              } catch (err: any) {
                toastBus.push({
                  tone: 'destructive',
                  message: '轮换失败',
                  detail: err.body?.error ?? err.message,
                })
              } finally {
                setSubmitting(false)
              }
            }}
          >
            {submitting ? '提交中…' : '确认轮换'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

function RollbackDialog({
  name,
  backups,
  onClose,
  onDone,
}: {
  name: string | null
  backups: SecretBackup[]
  onClose: () => void
  onDone: () => void
}) {
  const [chosen, setChosen] = useState<string | null>(null)
  return (
    <Dialog
      open={!!name}
      onOpenChange={(o) => {
        if (!o) {
          setChosen(null)
          onClose()
        }
      }}
      title={
        <span className="flex items-center gap-2">
          <Undo2 className="h-4 w-4 text-warning" />
          回滚到历史备份
        </span>
      }
      description="选择一个时间点的备份；当前状态会先被备份为 *-prerollback。"
    >
      <div className="space-y-2 max-h-80 overflow-auto">
        {backups.map((b) => (
          <label
            key={b.name}
            className={cn(
              'flex items-center gap-2 rounded-md border border-border bg-card/40 p-2 text-xs cursor-pointer',
              chosen === b.name && 'ring-1 ring-primary',
            )}
          >
            <input
              type="radio"
              name="backup"
              className="accent-primary"
              checked={chosen === b.name}
              onChange={() => setChosen(b.name)}
            />
            <span className="font-mono flex-1 truncate">{b.name}</span>
            <span className="text-muted-foreground">{(b.size / 1024).toFixed(1)} kB</span>
            <span className="text-muted-foreground">{formatRelative(b.ts)}</span>
          </label>
        ))}
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onClose}>
          取消
        </Button>
        <Button
          variant="warning"
          disabled={!chosen}
          onClick={async () => {
            if (!chosen) return
            try {
              await secureFetch(`/api/v1/secrets/rollback`, { method: 'POST', json: { backup: chosen } })
              toastBus.push({ tone: 'success', message: '已回滚', detail: chosen })
              onDone()
            } catch (err: any) {
              toastBus.push({ tone: 'destructive', message: '回滚失败', detail: err.message })
            }
          }}
        >
          确认回滚
        </Button>
      </div>
    </Dialog>
  )
}

interface AuditLine {
  ts?: string
  category?: string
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
  [k: string]: unknown
}

function HistoryDialog({ name, onClose }: { name: string | null; onClose: () => void }) {
  // F6 (P2) — fetch the per-secret audit trail.  The backend has
  // /secrets/audit (and the general /audit) but neither is filtered
  // by name; we filter client-side.  Pulling a generous window of 200
  // covers ~weeks of activity in normal usage.
  const audit = useQuery({
    queryKey: ['secret-audit', name],
    queryFn: () => secureFetch<{ items: AuditLine[] }>('/api/v1/audit?limit=200'),
    enabled: !!name,
  })
  const lines = (audit.data?.items ?? []).filter((l) => l.name === name || l.action === 'rollback')

  return (
    <Dialog
      open={!!name}
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
      title={
        <span className="flex items-center gap-2">
          <History className="h-4 w-4 text-primary" />
          {name} 历史
        </span>
      }
      description="来自审计日志的最近记录：rotate / test / rollback。点击右上角 ✕ 关闭。"
    >
      {audit.isLoading && <div className="text-xs text-muted-foreground">加载中…</div>}
      {audit.isError && <div className="text-xs text-destructive">无法读取审计日志</div>}
      {!audit.isLoading && lines.length === 0 && (
        <div className="text-xs text-muted-foreground">暂无事件</div>
      )}
      <ul className="space-y-1.5 max-h-80 overflow-auto text-xs font-mono">
        {lines.map((l, idx) => {
          const failed = l.ok === false
          return (
            <li
              key={`${l.ts ?? ''}-${idx}`}
              className="rounded-md border border-border/60 bg-card/40 p-2"
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full shrink-0',
                    failed ? 'bg-destructive' : 'bg-info',
                  )}
                />
                <span className="font-semibold">{l.action ?? l.category ?? 'event'}</span>
                {l.status != null && <span className="text-muted-foreground">· {String(l.status)}</span>}
                {l.ms != null && <span className="text-muted-foreground">· {l.ms}ms</span>}
                <span className="ml-auto text-muted-foreground">
                  {l.ts ? formatRelative(Date.parse(l.ts)) : ''}
                </span>
              </div>
              {(l.note ?? l.error) && (
                <div className="mt-1 text-[10px] text-muted-foreground break-all">
                  {String(l.note ?? l.error)}
                </div>
              )}
              {l.old_fp && l.new_fp && (
                <div className="mt-1 text-[10px] text-muted-foreground">
                  {l.old_fp} → {l.new_fp}
                </div>
              )}
              {l.backup && (
                <div className="mt-1 text-[10px] text-muted-foreground">backup: {l.backup}</div>
              )}
              {l.restored_from && (
                <div className="mt-1 text-[10px] text-muted-foreground">restored: {l.restored_from}</div>
              )}
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
