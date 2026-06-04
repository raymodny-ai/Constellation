/**
 * Widget registry — maps manifest.id → custom React component.
 * v1 keeps the list small; v1.1+ will accept a `component` field in
 * the YAML manifest and lazy-load from a CDN.
 */
import type { ComponentType } from 'react'
import { SystemClock } from '@/components/widgets/system-clock'
import { CroToday } from '@/components/widgets/cro-today'
import { HorizonSummary } from '@/components/widgets/horizon-summary'
import { Qlib1Quotes } from '@/components/widgets/qlib1-quotes'
import { CftcMovers } from '@/components/widgets/cftc-movers'
import { SystemHealth } from '@/components/widgets/system-health'
import type { ModuleManifest } from '@/types/manifest'

export const WIDGET_REGISTRY: Record<string, ComponentType<{ manifest: ModuleManifest }>> = {
  'system-clock': SystemClock,
  'cro-today': CroToday,
  'horizon-summary': HorizonSummary,
  'qlib1-quotes': Qlib1Quotes,
  'cftc-movers': CftcMovers,
  'system-health': SystemHealth,
}

export function resolveWidget(id: string): ComponentType<{ manifest: ModuleManifest }> | undefined {
  return WIDGET_REGISTRY[id]
}
