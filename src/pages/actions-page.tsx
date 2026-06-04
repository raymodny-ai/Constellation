import { useModuleStore } from '@/stores/module-store'
import { Card } from '@/components/ui/card'
import { WidgetFrame } from '@/components/shell/widget-frame'
import { ActionRunner } from '@/components/widgets/action-runner'
import { EmptyState } from '@/components/ui/empty-state'
import { PlayCircle } from 'lucide-react'

export function ActionsPage() {
  const { modules } = useModuleStore()
  const actions = modules.filter((m) => m.type === 'action-widget')

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <h1 className="text-xl font-semibold tracking-tight">动作控制台</h1>
        <span className="text-xs text-muted-foreground font-mono">
          {actions.length} registered
        </span>
      </div>

      {actions.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<PlayCircle className="h-5 w-5" />}
            title="没有已注册的动作"
            description="把 type: action-widget 的 yaml 放进 modules/ 目录即可在此出现。"
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {actions.map((m) => (
            <Card key={m.id} className="h-[28rem] overflow-hidden flex flex-col">
              <WidgetFrame manifest={m} className="border-0 shadow-none flex-1 min-h-0">
                <ActionRunner manifest={m} />
              </WidgetFrame>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
