/**
 * secureFetch — bearer-token injection plus retry behaviour.
 *
 * The Local-Network-Access opt-in lives on the *server* (the
 * `Access-Control-Allow-Private-Network: true` response header in
 * server/src/index.ts).  Per WICG/local-network-access a non-standard
 * client header does nothing and is removed here (F2 fix).
 */
import { useAuthStore } from '@/stores/auth-store'

export class ApiError extends Error {
  status: number
  body: unknown
  constructor(status: number, body: unknown, message: string) {
    super(message)
    this.status = status
    this.body = body
  }
}

export interface SecureFetchOptions extends Omit<RequestInit, 'body'> {
  body?: BodyInit | null
  json?: unknown
  /** When true (default), retry once on 401 after purging the token. */
  retriable?: boolean
  /** Optional fetch timeout in ms.  Defaults to 15s. */
  timeoutMs?: number
}

export async function secureFetch<T = unknown>(url: string, opts: SecureFetchOptions = {}): Promise<T> {
  const { json, retriable = true, headers, timeoutMs = 15_000, ...rest } = opts
  const token = useAuthStore.getState().token ?? ''
  const finalHeaders = new Headers(headers)
  finalHeaders.set('accept', finalHeaders.get('accept') ?? 'application/json')
  if (json !== undefined) {
    finalHeaders.set('content-type', 'application/json')
  }
  if (token) {
    finalHeaders.set('authorization', `Bearer ${token}`)
  }

  const body = json === undefined ? rest.body : JSON.stringify(json)
  // F4 (P2) — always attach an AbortSignal.timeout so a hung upstream
  // can't hold the UI hostage.  Callers that need a longer wait can
  // pass `timeoutMs`.
  const signal = rest.signal
    ? AbortSignal.any([rest.signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs)
  const res = await fetch(url, { ...rest, headers: finalHeaders, body, signal })
  const text = await res.text()
  let parsed: unknown
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = text
  }
  if (!res.ok) {
    if (res.status === 401 && retriable) {
      // F3 (P1) — purge the bad token AND retry once with no
      // Authorization header.  Some upstream errors (e.g. token
      // rotated server-side) are recoverable on the second attempt.
      useAuthStore.getState().clear()
      const retry = await secureFetch<T>(url, { ...opts, retriable: false })
      return retry
    }
    throw new ApiError(res.status, parsed, `HTTP ${res.status}`)
  }
  return parsed as T
}
