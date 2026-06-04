import { Moon, Sun, Monitor } from 'lucide-react'
import { useThemeStore, type ThemeMode } from '@/stores/theme-store'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const MODES: { value: ThemeMode; icon: React.ReactNode; label: string }[] = [
  { value: 'light', icon: <Sun className="h-4 w-4" />, label: '亮' },
  { value: 'dark', icon: <Moon className="h-4 w-4" />, label: '暗' },
  { value: 'system', icon: <Monitor className="h-4 w-4" />, label: '系统' },
]

export function ThemeToggle() {
  const { mode, setMode } = useThemeStore()
  return (
    <div className="hidden sm:flex items-center gap-0.5 p-0.5 rounded-md border border-border bg-card/60">
      {MODES.map((m) => (
        <button
          key={m.value}
          onClick={() => setMode(m.value)}
          aria-label={m.label}
          title={m.label}
          className={cn(
            'h-7 w-7 grid place-items-center rounded transition-colors',
            mode === m.value ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {m.icon}
        </button>
      ))}
    </div>
  )
}
