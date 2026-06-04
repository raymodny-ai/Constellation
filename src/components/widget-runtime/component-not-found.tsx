import { useState } from 'react'
import { useModuleStore } from '@/stores/module-store'
import { Button } from '@/components/ui/button'

/**
 * Shown when a widget id was removed but the layout still references it.
 */
export function ComponentNotFound({ id }: { id: string }) {
  const { modules } = useModuleStore()
  const [hidden, setHidden] = useState(false)
  if (hidden) return null
  return (
    <div className="h-full w-full flex flex-col items-center justify-center text-center gap-1 p-3 text-xs text-muted-foreground">
      <span className="text-base">∅</span>
      <p>
        模块 <code className="font-mono">{id}</code> 未注册。
      </p>
      <p className="text-[10px]">已注册：{modules.map((m) => m.id).join(' · ')}</p>
      <Button size="sm" variant="ghost" onClick={() => setHidden(true)}>
        隐藏此占位
      </Button>
    </div>
  )
}
