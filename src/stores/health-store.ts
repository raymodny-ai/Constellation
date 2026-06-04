import { create } from 'zustand'
import type { HealthResponse } from '@/types/manifest'

interface HealthState {
  overall: HealthResponse['overall'] | 'unknown'
  modules: { id: string; ok: boolean }[]
  ts: number
  setHealth: (overall: HealthResponse['overall'], modules: { id: string; ok: boolean }[]) => void
  setTimestamp: (ts: number) => void
}

export const useHealthStore = create<HealthState>((set) => ({
  overall: 'unknown',
  modules: [],
  ts: 0,
  setHealth: (overall, modules) => set({ overall, modules }),
  setTimestamp: (ts) => set({ ts }),
}))
