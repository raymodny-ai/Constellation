/**
 * Breakpoint helper — single source of truth for the three responsive
 * bands PRD §6.3 mandates.
 *
 * The hook is reactive: it subscribes to `resize` and to the
 * `matchMedia` change events for the boundary widths so that callers
 * (e.g. WidgetRenderer) re-render on cross-breakpoint transitions
 * (analysis-report §6 — "breakpoint-isolated layout persistence").
 */
import { useEffect, useState } from 'react'

export type Breakpoint = 'mobile' | 'tablet' | 'desktop'

const TABLET_MIN = 768
const DESKTOP_MIN = 1024

export function getBreakpoint(width: number): Breakpoint {
  if (width < TABLET_MIN) return 'mobile'
  if (width < DESKTOP_MIN) return 'tablet'
  return 'desktop'
}

function read(): Breakpoint {
  if (typeof window === 'undefined') return 'desktop'
  return getBreakpoint(window.innerWidth)
}

export function useBreakpoint(): Breakpoint {
  const [bp, setBp] = useState<Breakpoint>(read)

  useEffect(() => {
    if (typeof window === 'undefined') return
    let raf = 0
    const update = () => {
      // Coalesce resize bursts into one render per frame.
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => setBp(read()))
    }
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    // Cross-breakpoint transitions often don't fire `resize` (e.g.
    // when the soft-keyboard collapses) — subscribe to matchMedia too.
    const mqls = [
      window.matchMedia(`(min-width: ${TABLET_MIN}px)`),
      window.matchMedia(`(min-width: ${DESKTOP_MIN}px)`),
    ]
    mqls.forEach((mql) => mql.addEventListener('change', update))
    // Sync once on mount in case the initial render ran during SSR /
    // before the layout settled.
    setBp(read())
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      mqls.forEach((mql) => mql.removeEventListener('change', update))
    }
  }, [])

  return bp
}
