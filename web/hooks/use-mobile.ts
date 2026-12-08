import * as React from "react"

const QUERY = "(max-width: 767px)"

const subscribe = (changed: () => void) => {
  const mql = window.matchMedia(QUERY)
  mql.addEventListener("change", changed)
  return () => mql.removeEventListener("change", changed)
}

export function useIsMobile() {
  return React.useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false)
}
