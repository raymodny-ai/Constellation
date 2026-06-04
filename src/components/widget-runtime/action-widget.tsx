import { Button } from '@/components/ui/button'
import type { ModuleManifest } from '@/types/manifest'
import { ActionRunner } from '@/components/widgets/action-runner'

export function ActionWidget({ manifest }: { manifest: ModuleManifest }) {
  if (!manifest.action) {
    return <div className="text-xs text-muted-foreground">未配置 action</div>
  }
  return (
    <div className="h-full flex flex-col gap-2 min-h-0">
      <ActionRunner manifest={manifest} />
    </div>
  )
}
