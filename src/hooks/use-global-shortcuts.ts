import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'

/**
 * Global keyboard shortcuts — round-3 audit H7.
 *
 *   r           — refresh all dashboard queries
 *   s           — jump to settings
 *   g 1/2/3/4   — go to dashboard / actions / settings / audit
 *   ⌘K / /      — open command palette
 *   ?           — open shortcut help
 *   Esc         — close any open dialog / palette
 */
export function useGlobalShortcuts() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const qc = useQueryClient()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const target = e.target as HTMLElement | null
      const inField = target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)

      if (e.key === 'Escape') {
        setHelpOpen(false)
        // palette is closed by its own onOpenChange, but cover the
        // case where the user is on the help dialog with palette
        // open underneath.
        return
      }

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
        e.preventDefault()
        setHelpOpen((v) => !v)
        return
      }
      if (!inField && !mod) {
        if (e.key === 'r' || e.key === 'R') {
          e.preventDefault()
          qc.invalidateQueries()
          return
        }
        if (e.key === 's' || e.key === 'S') {
          e.preventDefault()
          navigate('/settings')
          return
        }
      }
      if (!inField && /^g[1-4]$/.test(e.key)) {
        const n = Number(e.key[1])
        navigate(
          n === 1 ? '/' : n === 2 ? '/actions' : n === 3 ? '/settings' : '/settings/audit',
        )
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, qc, pathname])

  return { paletteOpen, setPaletteOpen, helpOpen, setHelpOpen }
}
