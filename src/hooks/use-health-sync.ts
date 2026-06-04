import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { secureFetch } from '@/lib/secure-fetch'
import { useHealthStore } from '@/stores/health-store'

export function useHealthSync() {
  const { setHealth, setTimestamp } = useHealthStore()
  const q = useQuery({
    queryKey: ['health'],
    queryFn: () => secureFetch<{ ok: boolean; overall: 'ok' | 'degraded' | 'down'; modules: { id: string; ok: boolean }[] }>(
      '/api/v1/health',
    ),
    refetchInterval: 10_000,
  })
  useEffect(() => {
    if (q.data) {
      setHealth(q.data.overall, q.data.modules)
      setTimestamp(Date.now())
    }
  }, [q.data, setHealth, setTimestamp])
}
