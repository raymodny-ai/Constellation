/**
 * PwaHttpsBanner — round-3 audit H9.
 *
 * Shown when the dashboard is being served from a non-secure context
 * that's not `localhost` (i.e. a LAN IP / hostname).  In that case
 * `navigator.serviceWorker` is `undefined` and the PWA install flow
 * is dead.  The banner links to `docs/HTTPS.md` for the three
 * supported TLS paths.
 *
 * Dismissed per-host (sessionStorage) so the banner doesn't nag once
 * the operator has acknowledged it.
 */
import { useState } from 'react'
import { ShieldAlert, X, ExternalLink } from 'lucide-react'

function isSecureNonLocalhost(): boolean {
  if (typeof window === 'undefined') return true
  const { protocol, hostname } = window.location
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') return true
  if (protocol === 'https:') return true
  return false
}

export function PwaHttpsBanner() {
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === 'undefined') return true
    return window.sessionStorage.getItem('pwa-https-banner-dismissed') === '1'
  })
  if (dismissed) return null
  if (isSecureNonLocalhost()) return null
  return (
    <div
      role="status"
      className="flex items-center gap-3 border-b border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground"
    >
      <ShieldAlert className="h-4 w-4 text-warning shrink-0" />
      <div className="flex-1 min-w-0">
        <span className="font-semibold">PWA 安装需要 HTTPS</span>
        <span className="ml-2 text-muted-foreground">
          当前来源 <code className="font-mono">{window.location.origin}</code> 不是 secure context，
          Service Worker 不会注册，PWA 安装入口将不可见。
        </span>
      </div>
      <a
        href="https://github.com/raymodny-ai/Constellation/blob/main/docs/HTTPS.md"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-primary hover:underline"
      >
        Tailscale / mkcert / Caddy <ExternalLink className="h-3 w-3" />
      </a>
      <button
        type="button"
        aria-label="关闭提示"
        onClick={() => {
          window.sessionStorage.setItem('pwa-https-banner-dismissed', '1')
          setDismissed(true)
        }}
        className="p-1 text-muted-foreground hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
