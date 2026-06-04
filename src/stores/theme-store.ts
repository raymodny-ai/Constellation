import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ThemeMode = 'light' | 'dark' | 'system'

interface ThemeState {
  mode: ThemeMode
  resolved: 'light' | 'dark'
  setMode: (m: ThemeMode) => void
  /** Resolved theme — kept in sync by the provider effect. */
  setResolved: (r: 'light' | 'dark') => void
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      mode: 'dark',
      resolved: 'dark',
      setMode: (m) => set({ mode: m }),
      setResolved: (r) => set({ resolved: r }),
    }),
    { name: 'constellation.theme' },
  ),
)
