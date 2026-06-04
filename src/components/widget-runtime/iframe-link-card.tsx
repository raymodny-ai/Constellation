import { useState } from 'react'
import { ExternalLink, Copy, Check, Monitor } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import type { ModuleManifest } from '@/types/manifest'

/**
 * Mobile-only fallback for `iframe` widgets (analysis-report fix #6):
 * instead of letting iOS Safari's "respect real content height" flatten
 * the dashboard layout, we render a tidy launchpad card.
 *
 * Round-4 audit P4 — three small UX wins for the mobile case:
 *  1. A "copy URL" button — long-press-on-link is unreliable on
 *     mobile, and the user frequently wants to share the link to
 *     another device on the LAN.  `navigator.clipboard.writeText`
 *     falls back gracefully in older browsers.
 *  2. A "desktop hint" pill that explains why this is a card and
 *     not the iframe itself — saves a confused support ticket.
 *  3. A visible "Open in new tab" affordance with both the URL
 *     hostname (so the user knows where they're going) and the
 *     button label.
 */
export function IframeLinkCard({ manifest }: { manifest: ModuleManifest }) {
  const url = manifest.endpoint ?? '#'
  const hostname = (() => {
    try {
      return new URL(url).hostname
    } catch {
      return url
    }
  })()
  const [copied, setCopied] = useState(false)
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      // Reset the check-mark after a beat so a second copy animates
      // again.  1.5s matches Material/snackbar conventions.
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard API blocked (insecure context, permissions) — fall
      // back to a text-area + execCommand for older mobile browsers.
      const ta = document.createElement('textarea')
      ta.value = url
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      try {
        document.execCommand('copy')
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      } catch {
        // Last-ditch: do nothing.  The user can long-press the URL.
      } finally {
        document.body.removeChild(ta)
      }
    }
  }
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
      {/* P4 — desktop hint.  Renders only when the viewport is
          desktop-class (md:hidden inside the card means *hide on
          desktop*), but the iframe-link-card itself only mounts on
          the mobile fallback path, so this hint is shown whenever
          the user is on mobile *and* this card is in use.  Saves a
          "why isn't this an iframe?" support message. */}
      <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
        <Monitor className="h-3 w-3" />
        <span>桌面端浏览器可直接嵌入 Iframe</span>
      </div>
      {/* Hostname preview — operators want to know where the link
          goes before tapping.  Truncated with a tooltip. */}
      <div
        className="text-[10px] font-mono text-muted-foreground/80 max-w-[18rem] truncate"
        title={url}
      >
        {hostname}
      </div>
      <div className="flex items-center gap-2 mt-2">
        <Button
          variant="default"
          size="sm"
          onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
        >
          打开 <ExternalLink className="h-3.5 w-3.5 ml-1" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={onCopy}
          aria-label={copied ? 'URL 已复制' : '复制 URL'}
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 mr-1 text-emerald-500" /> 已复制
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 mr-1" /> 复制链接
            </>
          )}
        </Button>
      </div>
    </Card>
  )
}
