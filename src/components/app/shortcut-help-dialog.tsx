/**
 * ShortcutHelpDialog — round-3 audit H7.
 *
 * Shown when the user hits "?".  Lists every global keyboard shortcut
 * with a one-line description.  Tied into Esc to close.
 */
import { Dialog } from '@/components/ui/dialog'

interface Shortcut {
  keys: string[]
  desc: string
}

const SHORTCUTS: { group: string; items: Shortcut[] }[] = [
  {
    group: '导航',
    items: [
      { keys: ['g', '1'], desc: '总览仪表盘' },
      { keys: ['g', '2'], desc: '动作 / Action 列表' },
      { keys: ['g', '3'], desc: '设置' },
      { keys: ['g', '4'], desc: '审计日志' },
      { keys: ['s'], desc: '快速跳到设置' },
    ],
  },
  {
    group: '操作',
    items: [
      { keys: ['r'], desc: '刷新所有看板数据 (invalidate queries)' },
      { keys: ['⌘', 'K'], desc: '打开命令面板' },
      { keys: ['/'], desc: '聚焦搜索' },
    ],
  },
  {
    group: '辅助',
    items: [
      { keys: ['?'], desc: '打开 / 关闭本帮助' },
      { keys: ['Esc'], desc: '关闭弹窗 / 命令面板' },
    ],
  },
]

export function ShortcutHelpDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="键盘快捷键"
      description="点击右上角 ✕ 或按 Esc 关闭。"
    >
      <div className="space-y-4 max-h-80 overflow-auto pr-2">
        {SHORTCUTS.map((g) => (
          <div key={g.group}>
            <div className="text-[10px] font-medium text-muted-foreground mb-1.5 tracking-wider uppercase">
              {g.group}
            </div>
            <ul className="space-y-1.5">
              {g.items.map((s, i) => (
                <li
                  key={`${g.group}-${i}`}
                  className="flex items-center gap-2 text-xs"
                >
                  <span className="font-mono flex-shrink-0 inline-flex items-center gap-1">
                    {s.keys.map((k) => (
                      <kbd
                        key={k}
                        className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded border border-border bg-muted/50 px-1.5 text-[10px] font-mono"
                      >
                        {k}
                      </kbd>
                    ))}
                  </span>
                  <span className="text-muted-foreground">{s.desc}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Dialog>
  )
}
