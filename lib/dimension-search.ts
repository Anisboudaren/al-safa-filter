// Dimension matching for filters.
// Ext and H are whole millimetres (air filters sometimes store two values like "190/138").
// Int is a diameter for air filters but a thread for oil/fuel filters ("M20x1,5", '3/4"x16').
// Numbers match exactly or within CLOSE_MM; threads only match exactly.

export const CLOSE_MM = 2

export type DimensionKey = "Ext" | "Int" | "H"
export type DimensionQuery = Partial<Record<DimensionKey, string>>

export type FieldMatch = { key: DimensionKey; searched: string; found: string; diff: number }
export type DimensionMatch<T> = { item: T; exact: boolean; maxDiff: number; fields: FieldMatch[] }

const normalizeThread = (v: string) => v.toLowerCase().replace(/\s+/g, "").replace(/,/g, ".").replace(/[×*]/g, "x")

/** "150", "150 mm", "150,5" -> 150 / 150.5; anything else -> null. */
export function parseMillimetres(value: string): number | null {
  const m = value.trim().toLowerCase().replace(",", ".").match(/^(\d+(?:\.\d+)?)\s*(mm)?$/)
  return m ? Number(m[1]) : null
}

function isThread(value: string): boolean {
  return /[a-z"x]/i.test(value) && !/^\d+(?:[.,]\d+)?\s*\/\s*[a-z]$/i.test(value.trim())
}

/** Numbers stored in a cell: "190/138" -> [190, 138], "81/F" -> [81], "92,5/F" -> [92.5]. */
function numbersIn(value: string): number[] {
  return value
    .split("/")
    .map((part) => parseMillimetres(part.replace(/[a-z]+$/i, "").trim()))
    .filter((n): n is number => n !== null)
}

function matchField(key: DimensionKey, searched: string, stored: string | null | undefined): FieldMatch | null {
  if (!stored) return null
  const wanted = parseMillimetres(searched)

  if (wanted === null) {
    // Thread or other text: exact match after cleaning spaces and commas.
    return normalizeThread(stored) === normalizeThread(searched) ? { key, searched, found: stored, diff: 0 } : null
  }
  if (key === "Int" && isThread(stored)) return null

  const diffs = numbersIn(stored).map((n) => Math.abs(n - wanted))
  if (diffs.length === 0) return null
  const diff = Math.min(...diffs)
  return diff <= CLOSE_MM ? { key, searched, found: stored, diff: Math.round(diff * 10) / 10 } : null
}

/** Every item matching all given dimensions, exact matches first, then the closest. */
export function matchDimensions<T extends Partial<Record<DimensionKey, string | null>>>(
  items: T[],
  query: DimensionQuery,
): DimensionMatch<T>[] {
  const keys = (Object.keys(query) as DimensionKey[]).filter((k) => query[k]?.trim())
  if (keys.length === 0) return []

  const out: DimensionMatch<T>[] = []
  for (const item of items) {
    const fields: FieldMatch[] = []
    let ok = true
    for (const key of keys) {
      const f = matchField(key, query[key]!.trim(), item[key])
      if (!f) {
        ok = false
        break
      }
      fields.push(f)
    }
    if (!ok) continue
    const maxDiff = Math.max(...fields.map((f) => f.diff))
    out.push({ item, exact: maxDiff === 0, maxDiff, fields })
  }
  return out.sort((a, b) => a.maxDiff - b.maxDiff)
}
