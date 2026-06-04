import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { secureFetch } from '@/lib/secure-fetch'
import { useSecretsStore } from '@/stores/secrets-store'
import type { SecretItem } from '@/types/manifest'

export function useSecretsSync() {
  const { setSecrets, setDependencyGraph } = useSecretsStore()

  const secrets = useQuery({
    queryKey: ['secrets'],
    queryFn: () => secureFetch<{ items: SecretItem[] }>('/api/v1/secrets'),
    refetchInterval: 30_000,
  })
  const deps = useQuery({
    queryKey: ['dependencies'],
    queryFn: () => secureFetch<Record<string, string[]>>('/api/v1/dependencies'),
    refetchInterval: 60_000,
  })

  useEffect(() => {
    if (secrets.data) setSecrets(secrets.data.items)
  }, [secrets.data, setSecrets])
  useEffect(() => {
    if (deps.data) setDependencyGraph(deps.data)
  }, [deps.data, setDependencyGraph])
}
