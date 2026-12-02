"use client"

import { useEffect, useState } from "react"

/**
 * Returns the subset of `urls` that actually exist (HEAD request), so links to files
 * that are not uploaded yet are hidden instead of opening an error page.
 */
export function useAvailableFiles(urls: string[]): Set<string> {
  const [available, setAvailable] = useState<Set<string>>(new Set())
  const key = urls.join("|")

  useEffect(() => {
    let cancelled = false
    Promise.all(
      urls.map((url) =>
        fetch(url, { method: "HEAD" })
          .then((r) => (r.ok ? url : null))
          .catch(() => null),
      ),
    ).then((results) => {
      if (!cancelled) setAvailable(new Set(results.filter((u): u is string => u !== null)))
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return available
}
