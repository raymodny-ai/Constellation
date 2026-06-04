import { Command } from 'cmdk'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  PlayCircle,
  KeyRound,
  Settings,
  Search,
  RefreshCcw,
  Trash2,
} from 'lucide-react'
import { useModuleStore } from '@/stores/module-store'
import { useGlobalShortcuts } from '@/hooks/use-global-shortcuts'
import { Dialog } from '@/components/ui/dialog'
import { useLayoutStore } from '@/stores/layout-store'
import { toastBus } from '@/components/app/toast-host'

export function CommandPalette() {
  const navigate = useNavigate()
  const { paletteOpen, setPaletteOpen } = useGlobalShortcuts()
  const { modules } = useModuleStore()
  const { reset } = useLayoutStore()
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!paletteOpen) setSearch('')
  }, [paletteOpen])

  return (
    <Dialog
      open={paletteOpen}
      onOpenChange={setPaletteOpen}
      className="max-w-2xl"
      hideClose
    >
      <Command label="Command palette" className="w-full">
        <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Command.Input
            value={search}
            onValueChange={setSearch}
            autoFocus
            placeholder="搜索模块、命令、设置…"
            className="flex-1 bg-transparent outline-none text-sm placeholder:text-muted-foreground"
          />
        </div>
        <Command.List className="max-h-[60vh] overflow-y-auto p-1">
          <Command.Empty className="py-6 text-center text-xs text-muted-foreground">
            无匹配结果
          </Command.Empty>

          <Command.Group heading="导航" className="cmd-group">
            <Item
              icon={<LayoutDashboard className="h-4 w-4" />}
              onSelect={() => go(navigate, setPaletteOpen, '/')}
            >
              仪表盘
            </Item>
            <Item
              icon={<PlayCircle className="h-4 w-4" />}
              onSelect={() => go(navigate, setPaletteOpen, '/actions')}
            >
              动作控制台
            </Item>
            <Item
              icon={<KeyRound className="h-4 w-4" />}
              onSelect={() => go(navigate, setPaletteOpen, '/settings/secrets')}
            >
              密钥管理
            </Item>
            <Item
              icon={<Settings className="h-4 w-4" />}
              onSelect={() => go(navigate, setPaletteOpen, '/settings')}
            >
              设置
            </Item>
          </Command.Group>

          <Command.Group heading="模块" className="cmd-group">
            {modules.map((m) => (
              <Item
                key={m.id}
                icon={<span className="text-base">{m.icon}</span>}
                onSelect={() => {
                  navigate(`/?focus=${m.id}`)
                  setPaletteOpen(false)
                }}
              >
                <div className="flex flex-col">
                  <span>{m.name}</span>
                  <span className="text-[10px] text-muted-foreground font-mono">
                    {m.type} · {m.category}
                  </span>
                </div>
              </Item>
            ))}
          </Command.Group>

          <Command.Group heading="操作" className="cmd-group">
            <Item
              icon={<RefreshCcw className="h-4 w-4" />}
              onSelect={() => {
                window.location.reload()
              }}
            >
              重新拉取模块清单
            </Item>
            <Item
              icon={<Trash2 className="h-4 w-4" />}
              onSelect={() => {
                reset()
                toastBus.push({ tone: 'info', message: '布局已重置' })
                setPaletteOpen(false)
              }}
            >
              重置布局
            </Item>
          </Command.Group>
        </Command.List>
      </Command>
    </Dialog>
  )
}

function go(
  navigate: ReturnType<typeof useNavigate>,
  close: (v: boolean) => void,
  to: string,
) {
  navigate(to)
  close(false)
}

function Item({
  children,
  icon,
  onSelect,
}: {
  children: React.ReactNode
  icon: React.ReactNode
  onSelect: () => void
}) {
  return (
    <Command.Item
      onSelect={onSelect}
      className="cmd-item"
    >
      <span className="text-muted-foreground">{icon}</span>
      <span className="flex-1 truncate">{children}</span>
    </Command.Item>
  )
}
