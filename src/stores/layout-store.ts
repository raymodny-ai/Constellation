/**
 * Layout store — *breakpoint-isolated*, per the analysis report §5.
 * Each viewport (desktop / tablet / mobile) keeps its own layout array
 * so collapsing a 12-col desktop into a 1-col phone doesn't write
 * back a destroyed grid to the wide viewport.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Breakpoint } from '@/lib/breakpoint'

export interface GridItem {
  i: string
  x: number
  y: number
  w: number
  h: number
  minW?: number
  minH?: number
  static?: boolean
}

export interface Layouts {
  desktop: GridItem[]
  tablet: GridItem[]
  mobile: GridItem[]
}

interface LayoutState {
  layouts: Layouts
  hidden: string[] // modules user has hidden
  setLayout: (bp: Breakpoint, items: GridItem[]) => void
  toggleHidden: (id: string) => void
  reset: () => void
  import: (payload: Partial<Layouts>) => void
  export: () => Layouts
}

const initial: Layouts = { desktop: [], tablet: [], mobile: [] }

export const useLayoutStore = create<LayoutState>()(
  persist(
    (set, get) => ({
      layouts: initial,
      hidden: [],
      setLayout: (bp, items) =>
        set((s) => ({ layouts: { ...s.layouts, [bp]: items } })),
      toggleHidden: (id) =>
        set((s) => ({
          hidden: s.hidden.includes(id) ? s.hidden.filter((x) => x !== id) : [...s.hidden, id],
        })),
      reset: () => set({ layouts: initial, hidden: [] }),
      import: (payload) => set((s) => ({ layouts: { ...s.layouts, ...payload } })),
      export: () => get().layouts,
    }),
    { name: 'constellation.layout.v2' },
  ),
)
