import type { SupabaseClient } from "@supabase/supabase-js"
import type { Product, ProductExtraReference } from "@/lib/supabase"
import {
  REFERENCE_SEARCH_FIELDS,
  buildExtraReferenceSearchConditions,
  buildReferenceSearchConditions,
  buildReferenceSearchSuggestions,
  normalizeReference,
  productMatchesReference,
  referencesMatch,
} from "@/lib/search-utils"

export type ReferenceMatchVia = {
  source: "column" | "extra"
  field: string
  value: string
}

export type ReferenceMatch = { product: Product; matchedVia: ReferenceMatchVia }

export type ReferenceSearchResult =
  /** `product`/`matchedVia` are the first match; `matches` holds every product that matched. */
  | { status: "found"; product: Product; matchedVia: ReferenceMatchVia; matches: ReferenceMatch[] }
  | {
      status: "not_found"
      reason: "no_match" | "ambiguous" | "empty"
      matchCount?: number
      suggestions: string[]
    }

type MatchCandidate = {
  product: Product
  matchedVia: ReferenceMatchVia
}

export async function searchProductByReference(
  supabase: SupabaseClient,
  searchTerm: string,
  options?: { fields?: readonly string[] },
): Promise<ReferenceSearchResult> {
  const trimmed = searchTerm.trim()
  if (!trimmed) {
    return { status: "not_found", reason: "empty", suggestions: [] }
  }

  const fields = options?.fields ?? REFERENCE_SEARCH_FIELDS
  const suggestions = buildReferenceSearchSuggestions(trimmed)
  const candidates = new Map<number, MatchCandidate>()

  const productConditions = buildReferenceSearchConditions(trimmed, fields)
  const extraConditions = buildExtraReferenceSearchConditions(trimmed)

  const [productsResult, extraRefsResult] = await Promise.all([
    productConditions.length > 0
      ? supabase.from("products").select("*").or(productConditions.join(",")).limit(200)
      : Promise.resolve({ data: [] as Product[], error: null }),
    extraConditions.length > 0
      ? supabase.from("product_extra_references").select("*").or(extraConditions.join(",")).limit(200)
      : Promise.resolve({ data: [] as ProductExtraReference[], error: null }),
  ])

  if (productsResult.error) {
    console.error("Reference search products error:", productsResult.error)
  }
  if (extraRefsResult.error) {
    console.error("Reference search extra refs error:", extraRefsResult.error)
  }

  for (const product of productsResult.data ?? []) {
    if (!product.id) continue
    const match = productMatchesReference(product, trimmed, fields)
    if (match) {
      candidates.set(product.id, {
        product,
        matchedVia: { source: "column", field: match.field, value: match.value },
      })
    }
  }

  const matchingExtraRefs = (extraRefsResult.data ?? []).filter(
    (ref) => ref.ref_value && referencesMatch(ref.ref_value, trimmed),
  )

  const extraProductIds = [
    ...new Set(
      matchingExtraRefs
        .map((ref) => ref.product_id)
        .filter((id) => !candidates.has(id)),
    ),
  ]

  if (extraProductIds.length > 0) {
    const { data: extraProducts, error } = await supabase
      .from("products")
      .select("*")
      .in("id", extraProductIds)

    if (error) {
      console.error("Reference search extra products error:", error)
    } else {
      for (const product of extraProducts ?? []) {
        if (!product.id || candidates.has(product.id)) continue
        const extraRef = matchingExtraRefs.find((ref) => ref.product_id === product.id)
        if (extraRef?.ref_value) {
          candidates.set(product.id, {
            product,
            matchedVia: {
              source: "extra",
              field: extraRef.ref_name || "extra",
              value: extraRef.ref_value,
            },
          })
        }
      }
    }
  }

  // Second pass: the stored value may use spaces/slashes in other places ("W 712/75" vs "W712/75").
  // Look up with a loose pattern, then keep only exact matches after normalisation.
  if (candidates.size === 0) {
    const key = normalizeReference(trimmed)
    if (key.length >= 4) {
      const loose = `%${key.split("").join("%")}%`
      const { data } = await supabase
        .from("products")
        .select("*")
        .or(fields.map((f) => `${f}.ilike.${loose}`).join(","))
        .limit(300)
      for (const product of data ?? []) {
        if (!product.id) continue
        const match = productMatchesReference(product, trimmed, fields)
        if (match) {
          candidates.set(product.id, { product, matchedVia: { source: "column", field: match.field, value: match.value } })
        }
      }
    }
  }

  // Our own number alone ("104") finds OBS-104 and its variants (OBS-104 A...).
  if (/^\d{2,5}$/.test(trimmed)) {
    const { data } = await supabase.from("products").select("*").ilike("ALSAFA", `%${trimmed}%`).limit(100)
    for (const product of data ?? []) {
      if (!product.id || candidates.has(product.id) || !product.ALSAFA) continue
      const numberPart = product.ALSAFA.replace(/^[A-Za-z]+[\s-]*/, "").match(/^\d+/)?.[0]
      if (numberPart === trimmed) {
        candidates.set(product.id, { product, matchedVia: { source: "column", field: "ALSAFA", value: product.ALSAFA } })
      }
    }
  }

  const matches = Array.from(candidates.values()).sort((a, b) =>
    (a.product.ALSAFA || "").localeCompare(b.product.ALSAFA || "", undefined, { numeric: true }),
  )

  if (matches.length > 0) {
    return { status: "found", product: matches[0].product, matchedVia: matches[0].matchedVia, matches }
  }

  return { status: "not_found", reason: "no_match", suggestions }
}

export type ReferenceSearchFilters = {
  origine?: string
  alsafa?: string
  filtration?: string
}

export function applyReferenceSearchFilters(
  result: ReferenceSearchResult,
  filters: ReferenceSearchFilters,
  searchTerm: string,
): ReferenceSearchResult {
  if (result.status !== "found") return result

  const keep = result.matches.filter(({ product }) => {
    if (filters.origine && filters.origine !== "all" && product.REF_ORG !== filters.origine) return false
    if (filters.alsafa && filters.alsafa !== "all" && product.ALSAFA !== filters.alsafa) return false
    if (filters.filtration && filters.filtration !== "all" && product.filtration_system !== filters.filtration) return false
    return true
  })

  if (keep.length === 0) {
    return { status: "not_found", reason: "no_match", suggestions: buildReferenceSearchSuggestions(searchTerm) }
  }
  return { status: "found", product: keep[0].product, matchedVia: keep[0].matchedVia, matches: keep }
}
