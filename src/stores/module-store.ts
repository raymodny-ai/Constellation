import { create } from 'zustand'
import type { ModuleManifest } from '@/types/manifest'

interface ModuleState {
  modules: ModuleManifest[]
  setAll: (m: ModuleManifest[]) => void
  byId: (id: string) => ModuleManifest | undefined
  byType: (t: ModuleManifest['type']) => ModuleManifest[]
  byCategory: (c: ModuleManifest['category']) => ModuleManifest[]
}

export const useModuleStore = create<ModuleState>((set, get) => ({
  modules: [],
  setAll: (modules) => set({ modules }),
  byId: (id) => get().modules.find((m) => m.id === id),
  byType: (t) => get().modules.filter((m) => m.type === t),
  byCategory: (c) => get().modules.filter((m) => m.category === c),
}))
