/**
 * Secrets / dependency store.
 *
 * The "secret → dependent action widgets" graph drives the
 * Warning-Badge and intercept-modal logic from analysis-report §4.2.
 */
import { create } from 'zustand'
import type { SecretItem } from '@/types/manifest'

interface DependencyGraph {
  // secret_name → [action_id, ...]
  [secret: string]: string[]
}

interface SecretState {
  secrets: SecretItem[]
  lastTested: Record<string, { ok: boolean; ts: number; note?: string }>
  dependencyGraph: DependencyGraph
  setSecrets: (s: SecretItem[]) => void
  setDependencyGraph: (g: DependencyGraph) => void
  markTested: (name: string, ok: boolean, note?: string) => void
  /**
   * Are any of the secrets required by this action widget failing?
   * Used to mount the dependency-warning badge in <ActionRunner>.
   */
  failingDeps: (actionId: string, envRequired: string[]) => string[]
}

export const useSecretsStore = create<SecretState>((set, get) => ({
  secrets: [],
  lastTested: {},
  dependencyGraph: {},
  setSecrets: (s) => set({ secrets: s }),
  setDependencyGraph: (g) => set({ dependencyGraph: g }),
  markTested: (name, ok, note) =>
    set((s) => ({ lastTested: { ...s.lastTested, [name]: { ok, ts: Date.now(), note } } })),
  failingDeps: (actionId: string, envRequired: string[]) => {
    const state = get()
    const tested = state.lastTested
    const graph = state.dependencyGraph
    return envRequired.filter((k) => {
      // F7 (P2) fix: the `actionId` argument is now actually used.
      // A required key is "failing" if ANY of the following hold:
      //   1. It has been tested and the test reported ok:false.
      //   2. The dependency graph has been hydrated AND this action
      //      isn't registered against the key.  This catches two
      //      misconfigurations that the old code missed silently:
      //        (a) the manifest declares an `env_required` key the
      //            server-side `buildDependencyGraph()` doesn't see
      //            (typo / stale cache);
      //        (b) the action is being run under a different id than
      //            the dependency graph recorded.
      //  Untested keys (no entry in `lastTested`) are NOT treated as
      //  failing — that would over-block the run button on a fresh
      //  install.  The UI already renders untested badges as `muted`
      //  via action-runner.tsx so the operator still sees them.
      if (tested[k] && !tested[k].ok) return true
      const graphList = graph[k]
      if (graphList && !graphList.includes(actionId)) return true
      return false
    })
  },
}))
