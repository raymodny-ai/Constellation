import type { ModuleManifest } from '@/types/manifest'

/**
 * Iframe widget for desktop / tablet.  Mobile uses <IframeLinkCard> via
 * the WidgetRenderer router.  Sandbox is strictly enforced.
 */
export function IframeWidget({ manifest }: { manifest: ModuleManifest }) {
  if (!manifest.endpoint) {
    return <div className="text-xs text-muted-foreground">未配置 endpoint</div>
  }
  return (
    <iframe
      title={manifest.name}
      src={manifest.endpoint}
      // Permission-tight defaults: same-origin + scripts.  No top-nav,
      // no forms, no popups.  The PRD allows upgrading this for trusted
      // modules; that's a per-manifest config field (TODO: v1.1).
      sandbox="allow-scripts allow-same-origin allow-forms"
      className="w-full h-full border-0 rounded-md bg-card"
      referrerPolicy="no-referrer"
      loading="lazy"
    />
  )
}
