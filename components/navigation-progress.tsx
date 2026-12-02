"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"

const SHOW_AFTER_MS = 300
const GIVE_UP_AFTER_MS = 15000
const START_EVENT = "alsafa:navigation-start"

/** Call before router.push()/router.replace() so the loader can appear for slow page switches. */
export function startNavigationProgress() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(START_EVENT))
}

function isInternalNavigation(anchor: HTMLAnchorElement, event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0) return false
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false
  if (anchor.target && anchor.target !== "_self") return false
  if (anchor.hasAttribute("download")) return false
  const href = anchor.getAttribute("href")
  if (!href || href.startsWith("#") || /^(mailto|tel|javascript):/i.test(href)) return false

  const url = new URL(anchor.href, window.location.href)
  if (url.origin !== window.location.origin) return false
  if (url.pathname.startsWith("/media/") || /\.(pdf|jpe?g|png|webp|avif)$/i.test(url.pathname)) return false
  // Same page, only the #hash differs: no navigation.
  return !(url.pathname === window.location.pathname && url.search === window.location.search)
}

/**
 * Thin bar at the top of the screen plus a small spinner, shown only when switching
 * pages takes longer than 0.3 s. Fast switches show nothing.
 */
export function NavigationProgress() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [visible, setVisible] = useState(false)
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const giveUpTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const stop = () => {
    if (showTimer.current) clearTimeout(showTimer.current)
    if (giveUpTimer.current) clearTimeout(giveUpTimer.current)
    showTimer.current = null
    giveUpTimer.current = null
    setVisible(false)
  }

  const start = () => {
    stop()
    showTimer.current = setTimeout(() => setVisible(true), SHOW_AFTER_MS)
    giveUpTimer.current = setTimeout(stop, GIVE_UP_AFTER_MS)
  }

  // The new page has rendered: hide.
  useEffect(() => {
    stop()
  }, [pathname, searchParams])

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a")
      if (anchor && isInternalNavigation(anchor as HTMLAnchorElement, event)) start()
    }
    const onStart = () => start()
    // Back/forward buttons.
    const onPopState = () => start()

    document.addEventListener("click", onClick, true)
    window.addEventListener(START_EVENT, onStart)
    window.addEventListener("popstate", onPopState)
    return () => {
      document.removeEventListener("click", onClick, true)
      window.removeEventListener(START_EVENT, onStart)
      window.removeEventListener("popstate", onPopState)
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!visible) return null

  return (
    <div role="progressbar" aria-label="Loading page" aria-busy="true" className="pointer-events-none fixed inset-x-0 top-0 z-[9999]">
      <div className="h-[3px] w-full overflow-hidden bg-orange-100/60">
        <div className="h-full w-1/3 animate-[alsafa-progress_1.1s_ease-in-out_infinite] rounded-full bg-orange-500" />
      </div>
      <div className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-md">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-orange-500 border-t-transparent" />
      </div>
      <style>{`@keyframes alsafa-progress{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}`}</style>
    </div>
  )
}
