/**
 * PWA bootstrap.
 *
 * Implements the analysis-report fix #1: only register the service
 * worker when the page is being served from a *secure context*.  On
 * LAN HTTP (the v1 deployment target) we silently skip registration
 * rather than throwing a `SecurityError` into the global console and
 * killing React's initial render.
 */
import { registerSW as viteRegisterSW } from 'virtual:pwa-register'

export interface PwaRegistrationState {
  registered: boolean
  skippedReason?: string
  offlineReady: boolean
  needRefresh: boolean
  update: () => Promise<void>
}

export async function bootstrapPwa(): Promise<PwaRegistrationState> {
  const state: PwaRegistrationState = {
    registered: false,
    offlineReady: false,
    needRefresh: false,
    update: async () => undefined,
  }

  if (typeof window === 'undefined') return state

  const secure = window.isSecureContext
  if (!secure) {
    state.skippedReason = 'non-secure-context (LAN HTTP) — SW disabled'
    return state
  }

  if (!('serviceWorker' in navigator)) {
    state.skippedReason = 'serviceWorker unsupported'
    return state
  }

  try {
    const update = viteRegisterSW({
      immediate: true,
      onRegisteredSW(swUrl: string) {
        state.registered = true
        // eslint-disable-next-line no-console
        console.info('[pwa] service worker registered at', swUrl)
      },
      onOfflineReady() {
        state.offlineReady = true
      },
      onNeedRefresh() {
        state.needRefresh = true
      },
      onRegisterError(err: Error) {
        state.skippedReason = `register failed: ${err.message}`
      },
    })
    state.update = async () => {
      await update(true)
    }
  } catch (err) {
    state.skippedReason = (err as Error).message
  }
  return state
}
