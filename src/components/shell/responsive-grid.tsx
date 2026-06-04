/**
 * ResponsiveGrid — three breakpoints, each with its own column count
 * and per-row height.  State is read from / written to useLayoutStore
 * per-breakpoint so collapsing a desktop 12-col grid to mobile does
 * NOT blow away the desktop layout (analysis-report §5).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Responsive, WidthProvider, type Layout } from 'react-grid-layout'
import { useModuleStore } from '@/stores/module-store'
import { useLayoutStore, type GridItem } from '@/stores/layout-store'
import { useBreakpoint, getBreakpoint, type Breakpoint } from '@/lib/breakpoint'

const ResponsiveGridLayout = WidthProvider(Responsive)

const COLS: Record<Breakpoint, number> = {
  desktop: 12,
  tablet: 6,
  mobile: 1,
}

const BREAKPOINTS: Record<Breakpoint, number> = {
  desktop: 1024,
  tablet: 768,
  mobile: 0,
}

interface ResponsiveGridProps {
  children: (id: string) => React.ReactNode
  /** When true, allow drag/resize.  Disabled on touch-only. */
  editable?: boolean
}

export function ResponsiveGrid({ children, editable = true }: ResponsiveGridProps) {
  const bp = useBreakpoint()
  const { modules } = useModuleStore()
  const { layouts, setLayout } = useLayoutStore()
  const ref = useRef<HTMLDivElement>(null)

  // Build a layout for the *current* breakpoint, defaulting items
  // to their manifest's `defaultSize` if the user hasn't arranged yet.
  const currentLayout = useMemo<Layout[]>(() => {
    const stored = layouts[bp] ?? []
    const items: Layout[] = modules.map((m, i) => {
      const saved = stored.find((s) => s.i === m.id)
      if (saved) {
        return {
          i: m.id,
          x: saved.x,
          y: saved.y,
          w: saved.w,
          h: saved.h,
          minW: 1,
          minH: 1,
        }
      }
      const cols = COLS[bp]
      const w = clamp(Math.min(m.defaultSize.w, cols), 1, cols)
      const h = clamp(m.defaultSize.h, 1, 8)
      return { i: m.id, x: 0, y: i * h, w, h, minW: 1, minH: 1 }
    })
    return items
  }, [bp, layouts, modules])

  // Persist when user drops/resizes.
  const onLayoutChange = (_l: Layout[], allLayouts: { [k: string]: Layout[] }) => {
    const next: GridItem[] = (allLayouts[bp] ?? []).map((l) => ({
      i: l.i,
      x: l.x,
      y: l.y,
      w: l.w,
      h: l.h,
    }))
    setLayout(bp, next)
  }

  // Resize-observer re-render trigger so WidthProvider can recompute.
  const [, setTick] = useState(0)
  useEffect(() => {
    const onResize = () => setTick((t) => t + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return (
    <div ref={ref}>
      <ResponsiveGridLayout
        className="layout"
        layouts={{ [bp]: currentLayout }}
        breakpoints={BREAKPOINTS}
        cols={COLS}
        rowHeight={56}
        margin={[10, 10]}
        containerPadding={[0, 0]}
        isDraggable={editable}
        isResizable={editable}
        draggableHandle=".drag-handle"
        onLayoutChange={onLayoutChange}
        useCSSTransforms
        compactType="vertical"
        preventCollision={false}
      >
        {currentLayout.map((l) => (
          <div key={l.i} className="drag-handle cursor-grab active:cursor-grabbing">
            {children(l.i)}
          </div>
        ))}
      </ResponsiveGridLayout>
    </div>
  )
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n))
}
