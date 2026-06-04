import { useEffect } from 'react'
import { useThemeStore } from '@/stores/theme-store'

/** Watches system preference and writes the resolved theme to <html>. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { mode, setResolved } = useThemeStore()

  useEffect(() => {
    const root = document.documentElement
    const mql = window.matchMedia('(prefers-color-scheme: dark)')

    const apply = () => {
      const resolved = mode === 'system' ? (mql.matches ? 'dark' : 'light') : mode
      root.classList.toggle('dark', resolved === 'dark')
      root.style.colorScheme = resolved
      setResolved(resolved)
    }
    apply()
    mql.addEventListener('change', apply)
    return () => mql.removeEventListener('change', apply)
  }, [mode, setResolved])

  return <>{children}</>
}
