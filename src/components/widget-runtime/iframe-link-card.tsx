import { ExternalLink, ArrowUpRight } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import type { ModuleManifest } from '@/types/manifest'

/**
 * Mobile-only fallback for `iframe` widgets (analysis-report fix #6):
 * instead of letting iOS Safari's "respect real content height" flatten
 * the dashboard layout, we render a tidy launchpad card.
 */
export function IframeLinkCard({ manifest }: { manifest: ModuleManifest }) {
  const url = manifest.endpoint ?? '#'
  return (
    <Card className="h-full w-full flex flex-col items-center justify-center text-center gap-2 p-4">
      <div className="text-3xl leading-none">{manifest.icon}</div>
      <div className="text-sm font-semibold">{manifest.name}</div>
      <div className="text-[10px] text-muted-foreground font-mono uppercase tracking-wider">
        移动端 · 外链跳转
      </div>
      <p className="text-xs text-muted-foreground max-w-[20rem]">
        为避免 iOS Safari 嵌套 Iframe 撑高造成版面错位，移动端将打开独立标签页。
      </p>
      <Button
        variant="default"
        size="sm"
        className="mt-2"
        onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
      >
        打开 <ExternalLink className="h-3.5 w-3.5 ml-1" />
      </Button>
    </Card>
  )
}
