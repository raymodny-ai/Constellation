import { useEffect, useState } from 'react'
import { secureFetch } from '@/lib/secure-fetch'
import { useModuleStore } from '@/stores/module-store'
import type { ModuleManifest } from '@/types/manifest'

export function useModuleSync() {
  const { setAll } = useModuleStore()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const r = await secureFetch<{ modules: ModuleManifest[] }>('/api/v1/modules')
        if (!cancelled) {
          setAll(r.modules)
          setError(null)
        }
      } catch (err) {
        if (!cancelled) setError((err as Error).message)
      }
    }
    void load()
    const t = setInterval(load, 60_000)
    return () => {
      cancelled = true
      clearInterval(t)
    }
  }, [setAll])

  return { error }
}
