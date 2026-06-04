import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

/** Global keyboard shortcuts from PRD §4.3. */
export function useGlobalShortcuts() {
  const navigate = useNavigate()
  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const target = e.target as HTMLElement | null
      const inField = target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
        return
      }
      if (!inField && e.key === '/') {
        e.preventDefault()
        setPaletteOpen(true)
        return
      }
      if (!inField && e.key === '?') {
        // Help — TBD; for now open palette.
        setPaletteOpen(true)
        return
      }
      if (!inField && /^g[1-9]$/.test(e.key)) {
        const n = Number(e.key[1])
        navigate(n === 1 ? '/' : n === 2 ? '/actions' : n === 3 ? '/settings' : '/')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  return { paletteOpen, setPaletteOpen }
}
