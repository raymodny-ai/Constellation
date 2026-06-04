import { useQuery } from '@tanstack/react-query'
import { secureFetch } from '@/lib/secure-fetch'
import { SecretsTable } from '@/components/app/secrets-table'
import { Skeleton } from '@/components/ui/skeleton'

export function SecretsPage() {
  // Surface the secrets / dependency data once at the page level so
  // the table can subscribe to it.
  const health = useQuery({
    queryKey: ['health', 'secrets-page'],
    queryFn: () => secureFetch<{ ok: boolean }>('/api/v1/health'),
  })

  return (
    <div className="space-y-4 max-w-6xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">统一密钥管理</h1>
        <p className="text-sm text-muted-foreground">
          Constellation 不会把任何明文 Key 写入前端 —— 你看到的只是
          <span className="font-mono"> 首 4 + 末 4 </span> 的指纹与 12 位的 SHA-256 摘要。
        </p>
      </div>
      {health.isLoading ? <Skeleton className="h-96" /> : <SecretsTable />}
    </div>
  )
}
