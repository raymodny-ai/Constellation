import { useModuleStore } from '@/stores/module-store'
import { ErrorBoundary } from '@/components/app/error-boundary'
import { WidgetFrame } from '@/components/shell/widget-frame'
import { DataWidget } from '@/components/widget-runtime/data-widget'
import { IframeWidget } from '@/components/widget-runtime/iframe-widget'
import { IframeLinkCard } from '@/components/widget-runtime/iframe-link-card'
import { ActionWidget } from '@/components/widget-runtime/action-widget'
import { ComponentNotFound } from '@/components/widget-runtime/component-not-found'
import { useBreakpoint } from '@/lib/breakpoint'
import { useLayoutStore } from '@/stores/layout-store'
import type { ModuleManifest } from '@/types/manifest'

interface WidgetRendererProps {
  id: string
  onFocus?: () => void
}

/**
 * F8 (P2) — Build a fully-typed `ModuleManifest` stub from just an
 * id, instead of casting `id as any`.  The widget-frame only reads
 * id / name / icon / type, so a minimal stub is enough to render
 * the "not found" card.
 */
function notFoundStub(id: string): ModuleManifest {
  return {
    id,
    name: '组件未找到',
    version: '0.0.0',
    type: 'data-widget',
    category: 'misc',
    icon: '⚠️',
    refresh: '60s',
    defaultSize: { w: 2, h: 2 },
    config: {},
    permissions: [],
    network_access: 'lan',
    fs_sandbox: 'module_dir',
  }
}

/**
 * Routes a manifest to the right runtime component.
 * Implements analysis-report fix #6: <768px ⇒ iframe collapses into
 * a "Open in new tab" card to avoid the iOS Safari iframe height blowup.
 */
export function WidgetRenderer({ id, onFocus }: WidgetRendererProps) {
  const { byId } = useModuleStore()
  const bp = useBreakpoint()
  const m = byId(id)

  if (!m) {
    return (
      <WidgetFrame manifest={notFoundStub(id)}>
        <ComponentNotFound id={id} />
      </WidgetFrame>
    )
  }

  if (m.type === 'iframe' && bp === 'mobile') {
    return <IframeLinkCard manifest={m} />
  }

  return (
    <ErrorBoundary id={id}>
      <WidgetFrame manifest={m} onFocus={onFocus}>
        {m.type === 'data-widget' && <DataWidget manifest={m} />}
        {m.type === 'iframe' && <IframeWidget manifest={m} />}
        {m.type === 'action-widget' && <ActionWidget manifest={m} />}
      </WidgetFrame>
    </ErrorBoundary>
  )
}
