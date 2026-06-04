/**
 * useInViewport — round-3 audit H8.
 *
 * Returns `true` once the element is at least `threshold` fraction
 * visible in the viewport.  Disconnects on unmount and uses
 * `rootMargin: 200px` so widgets start fetching ~200px before they
 * scroll into view (eliminates the "blank pop-in" on slow networks).
 *
 * Falls back to `true` (i.e. immediately visible) when
 * `IntersectionObserver` isn't available — older browsers and SSR.
 */
import { useEffect, useRef, useState } from 'react'

interface Options {
  threshold?: number
  rootMargin?: string
  /** Skip the observation entirely and report as always-visible. */
  disabled?: boolean
}

export function useInViewport<T extends Element = HTMLDivElement>({
  threshold = 0.05,
  rootMargin = '200px',
  disabled = false,
}: Options = {}): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(disabled || typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    if (disabled) {
      setInView(true)
      return
    }
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const el = ref.current
    if (!el) return
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setInView(true)
            // Once visible, we can stop observing — the widget will
            // continue to render.  Re-observing only happens if the
            // caller unmounts the element.
            obs.disconnect()
            break
          }
        }
      },
      { threshold, rootMargin },
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [threshold, rootMargin, disabled])

  return [ref, inView]
}
