import { NavLink } from 'react-router-dom'
import { LayoutDashboard, PlayCircle, KeyRound, Settings } from 'lucide-react'
import { cn } from '@/lib/utils'

const TABS = [
  { to: '/', icon: LayoutDashboard, label: '面板' },
  { to: '/actions', icon: PlayCircle, label: '动作' },
  { to: '/settings/secrets', icon: KeyRound, label: '密钥' },
  { to: '/settings', icon: Settings, label: '设置' },
]

export function MobileTabBar() {
  return (
    <nav
      className={cn(
        'fixed bottom-0 left-0 right-0 z-40',
        'flex items-stretch justify-around border-t border-border bg-background/95 backdrop-blur-md',
        'pb-safe',
      )}
    >
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.to === '/'}
          className={({ isActive }) =>
            cn(
              'flex-1 flex flex-col items-center justify-center gap-1 h-14 text-[10px] uppercase tracking-wider',
              isActive ? 'text-primary' : 'text-muted-foreground',
            )
          }
        >
          <t.icon className="h-5 w-5" />
          {t.label}
        </NavLink>
      ))}
    </nav>
  )
}
