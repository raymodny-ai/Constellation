import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  PlayCircle,
  KeyRound,
  Settings,
  History,
  Search,
} from 'lucide-react'
import { useModuleStore } from '@/stores/module-store'
import { cn } from '@/lib/utils'

export function SideBar() {
  const { modules } = useModuleStore()
  const dataCount = modules.filter((m) => m.type === 'data-widget').length
  const iframeCount = modules.filter((m) => m.type === 'iframe').length
  const actionCount = modules.filter((m) => m.type === 'action-widget').length

  return (
    <div className="flex flex-col w-full h-full p-3 gap-4 overflow-y-auto">
      <nav className="flex flex-col gap-1 text-sm">
        <SideLink to="/" icon={<LayoutDashboard className="h-4 w-4" />}>
          仪表盘
        </SideLink>
        <SideLink to="/actions" icon={<PlayCircle className="h-4 w-4" />}>
          动作控制台
          <span className="ml-auto text-[10px] font-mono text-muted-foreground">{actionCount}</span>
        </SideLink>
        <SideLink to="/settings/secrets" icon={<KeyRound className="h-4 w-4" />}>
          密钥管理
        </SideLink>
        <SideLink to="/settings" icon={<Settings className="h-4 w-4" />}>
          设置
        </SideLink>
      </nav>

      <div>
        <h3 className="px-2 text-[10px] uppercase tracking-widest text-muted-foreground mb-2">
          模块
        </h3>
        <div className="grid grid-cols-3 gap-1 text-[10px] uppercase tracking-wider text-muted-foreground px-2 mb-1">
          <div>data</div>
          <div>iframe</div>
          <div>action</div>
        </div>
        <div className="grid grid-cols-3 gap-1 text-sm font-mono px-2">
          <div>{dataCount}</div>
          <div>{iframeCount}</div>
          <div>{actionCount}</div>
        </div>
      </div>

      <div className="mt-auto rounded-md border border-border bg-card/40 p-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5 text-foreground font-medium">
          <Search className="h-3.5 w-3.5" />
          快捷键
        </div>
        <ul className="mt-2 space-y-1 font-mono">
          <li><kbd className="kbd">⌘K</kbd> 命令面板</li>
          <li><kbd className="kbd">/</kbd> 搜索</li>
          <li><kbd className="kbd">g 1..9</kbd> 跳转</li>
        </ul>
      </div>
    </div>
  )
}

function SideLink({
  to,
  icon,
  children,
}: {
  to: string
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2.5 rounded-md px-2.5 h-9 transition-colors',
          isActive
            ? 'bg-primary/10 text-primary ring-1 ring-inset ring-primary/20'
            : 'text-muted-foreground hover:text-foreground hover:bg-accent',
        )
      }
    >
      {icon}
      <span className="truncate">{children}</span>
    </NavLink>
  )
}
