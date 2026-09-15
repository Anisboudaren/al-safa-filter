import {
  brandSlugFromDisplay,
  type CompatibilityPasteRow,
  type ParseStatus,
} from "@/lib/compatibility-paste-parser"

const DISPLACEMENT_RE = /\d+[.,]\d+/
const SECTION_SUFFIXES = ["VU/LT/LW", "4X4", "4WD"] as const

const BODY_STYLE_TOKENS = [
  "HATCHBACK VAN",
  "COMBI VAN",
  "SPORTSWAGON",
  "HATCHBACK",
  "DECAPOTABLE",
  "GRANDTOUR",
  "GRAND TOUR",
  "FASTBACK",
  "PICK-UP",
  "BERLINE",
  "BREAK",
  "COUPE",
  "COMBI",
  "ROADSTER",
  "STEPWAY",
  "VAN",
  "MPV",
]

const DRIVE_TOKENS = ["TRACTION INTEGRALE", "4X4", "4WD", "AWD"]

export type CompatibilityHtmlParseResult = {
  rows: CompatibilityPasteRow[]
  brandCount: number
  sectionCount: number
  rawCount: number
  duplicateCount: number
  warningCount: number
  errorCount: number
}

function stripTags(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim()
}

function parseBrandHeader(rawHeader: string): {
  brandDisplay: string
  brandSlug: string
  sectionTag: string
  bodyStyleFromSection: string
  driveFromSection: string
} {
  let header = stripTags(rawHeader).replace(/\s+/g, " ").trim()
  let sectionTag = ""
  let bodyStyleFromSection = ""
  let driveFromSection = ""

  for (const suffix of SECTION_SUFFIXES) {
    const re = new RegExp(`\\s+${suffix.replace(/\//g, "\\/")}$`, "i")
    if (re.test(header)) {
      sectionTag = suffix
      header = header.replace(re, "").trim()
      if (suffix === "VU/LT/LW") bodyStyleFromSection = "VU/LT/LW"
      if (suffix === "4X4" || suffix === "4WD") driveFromSection = suffix
      break
    }
  }

  const brandDisplay = header.toUpperCase()
  return {
    brandDisplay,
    brandSlug: brandSlugFromDisplay(brandDisplay),
    sectionTag,
    bodyStyleFromSection,
    driveFromSection,
  }
}

function extractFromHref(href: string): { brandSlugFromUrl: string; modelSlugFromUrl: string } {
  const brandMatch = href.match(/\/brand\/([^/]+)/i)
  const modelMatch = href.match(/\/model\/([^/]+)/i)
  return {
    brandSlugFromUrl: brandMatch?.[1] ?? "",
    modelSlugFromUrl: modelMatch?.[1] ?? "",
  }
}

function guessFuel(engine: string): string | null {
  const u = engine.toUpperCase()
  if (!engine.trim()) return null
  if (/\bLPG\b/.test(u)) return "LPG"
  if (/\bHYBRID\b/.test(u) || /\bE-TECH\b/.test(u) || /\bE-POWER\b/.test(u)) return "Hybrid"
  if (/\bFLEXFUEL\b/.test(u)) return "Flexfuel"
  return "Gasoline"
}

function guessTechnology(engine: string): string | null {
  const patterns = [
    "T-GDI",
    "T-GDi",
    "TGDI",
    "DIG-T",
    "DIG-S",
    "SCE",
    "MPI",
    "CVVT",
    "GDI",
    "GTI",
    "E-TECH",
    "E-POWER",
    "HYBRID 48V",
    "HYBRID",
    "TCE",
  ]
  for (const p of patterns) {
    if (engine.toUpperCase().includes(p.toUpperCase())) return p
  }
  return null
}

function guessPower(engine: string): string | null {
  const matches = [...engine.matchAll(/\b(\d{2,3})\b/g)].map((m) => m[1])
  const powers = matches.filter((n) => {
    const v = Number(n)
    return v >= 80 && v <= 500
  })
  return powers.length ? powers[powers.length - 1] : null
}

function extractTrailingTags(engineRaw: string): {
  engine_name: string
  body_style: string
  drive_type: string
  variant: string
} {
  let engine = engineRaw.trim()
  let body_style = ""
  let drive_type = ""
  let variant = ""

  const tryStrip = (tokens: string[], assign: (t: string) => void) => {
    let changed = true
    while (changed) {
      changed = false
      for (const token of [...tokens].sort((a, b) => b.length - a.length)) {
        const re = new RegExp(
          `(?:^|\\s+)${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
          "i",
        )
        if (re.test(engine)) {
          engine = engine.replace(re, "").trim()
          assign(token)
          changed = true
          break
        }
      }
    }
  }

  tryStrip(DRIVE_TOKENS, (t) => {
    drive_type = drive_type || t
  })
  tryStrip(BODY_STYLE_TOKENS, (t) => {
    body_style = body_style || t
  })

  const nismoRe = /\s+NISMO(?:\s+RS)?$/i
  if (nismoRe.test(engine)) {
    variant = (engine.match(nismoRe)?.[0] ?? "").trim()
    engine = engine.replace(nismoRe, "").trim()
  }

  return { engine_name: engine, body_style, drive_type, variant }
}

function splitLabel(label: string): {
  model_name: string
  engine_name: string
  parseStatus: ParseStatus
  warning: string | null
} {
  const trimmed = label.trim()
  const dispMatch = trimmed.match(DISPLACEMENT_RE)

  if (!dispMatch || dispMatch.index === undefined) {
    // Infiniti-style / no classic displacement: keep whole label as model, engine empty-ish
    // Prefer last numeric token as engine when present (FX 35 → model FX, engine 35)
    const parts = trimmed.split(/\s+/)
    if (parts.length >= 2 && /^\d+[A-Za-z]*$/i.test(parts[parts.length - 1])) {
      return {
        model_name: parts.slice(0, -1).join(" "),
        engine_name: parts[parts.length - 1],
        parseStatus: "warning",
        warning: "No classic displacement — split using trailing number",
      }
    }
    return {
      model_name: trimmed,
      engine_name: trimmed,
      parseStatus: "warning",
      warning: "No displacement found — used full label for model/engine",
    }
  }

  return {
    model_name: trimmed.slice(0, dispMatch.index).trim(),
    engine_name: trimmed.slice(dispMatch.index).trim(),
    parseStatus: "ok",
    warning: null,
  }
}

function dedupeKey(row: CompatibilityPasteRow): string {
  return [
    row.brand_slug,
    row.section_tag,
    row.model_name,
    row.engine_name,
    row.body_style,
    row.drive_type,
    row.variant,
  ]
    .map((v) => v.trim().toLowerCase())
    .join("|")
}

type SectionBlock = {
  headerHtml: string
  anchors: Array<{ href: string; labelHtml: string }>
}

/** Extract h4 sections + anchors without requiring a browser DOM. */
export function extractAccordionSections(html: string): SectionBlock[] {
  const cleaned = html.replace(/<!---->/g, "")
  const sections: SectionBlock[] = []

  // Prefer accordion body content when present
  const bodyMatch = cleaned.match(
    /<(?:div)[^>]*(?:ngbaccordionbody|accordion-body|ngb-accordion-item-\d+-collapse)[^>]*>([\s\S]*)/i,
  )
  const scope = bodyMatch?.[1] ?? cleaned

  const h4Regex = /<h4\b[^>]*>([\s\S]*?)<\/h4>/gi
  const matches: Array<{ index: number; headerHtml: string; end: number }> = []
  let m: RegExpExecArray | null
  while ((m = h4Regex.exec(scope)) !== null) {
    matches.push({ index: m.index, headerHtml: m[1], end: m.index + m[0].length })
  }

  if (matches.length === 0) {
    // Fallback: treat entire HTML as one anonymous section with all anchors
    const anchors: SectionBlock["anchors"] = []
    const aRe = /<a\b[^>]*href\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
    let a: RegExpExecArray | null
    while ((a = aRe.exec(scope)) !== null) {
      anchors.push({ href: a[1], labelHtml: a[2] })
    }
    if (anchors.length) {
      sections.push({ headerHtml: "", anchors })
    }
    return sections
  }

  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].end
    const end = i + 1 < matches.length ? matches[i + 1].index : scope.length
    const chunk = scope.slice(start, end)
    const anchors: SectionBlock["anchors"] = []
    const aRe = /<a\b[^>]*href\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
    let a: RegExpExecArray | null
    while ((a = aRe.exec(chunk)) !== null) {
      anchors.push({ href: a[1], labelHtml: a[2] })
    }
    sections.push({ headerHtml: matches[i].headerHtml, anchors })
  }

  return sections
}

let rowId = 0
function nextId(): string {
  rowId += 1
  return `html-row-${rowId}`
}

export function parseCompatibilityHtml(html: string): CompatibilityHtmlParseResult {
  rowId = 0
  const sections = extractAccordionSections(html)
  const rawRows: CompatibilityPasteRow[] = []
  const brands = new Set<string>()
  const sectionKeys = new Set<string>()

  for (const section of sections) {
    if (!section.headerHtml.trim() && section.anchors.length === 0) continue

    const header = section.headerHtml.trim()
      ? parseBrandHeader(section.headerHtml)
      : {
          brandDisplay: "",
          brandSlug: "",
          sectionTag: "",
          bodyStyleFromSection: "",
          driveFromSection: "",
        }

    if (header.brandSlug) brands.add(header.brandSlug)
    if (header.brandSlug || header.sectionTag) {
      sectionKeys.add(`${header.brandSlug}::${header.sectionTag || "default"}`)
    }

    // Enrich brand from first href if header missing
    let brandDisplay = header.brandDisplay
    let brandSlug = header.brandSlug
    let sectionTag = header.sectionTag
    let bodyStyleFromSection = header.bodyStyleFromSection
    let driveFromSection = header.driveFromSection

    if (!brandSlug && section.anchors[0]) {
      const { brandSlugFromUrl } = extractFromHref(section.anchors[0].href)
      if (brandSlugFromUrl.endsWith("-vultlw")) {
        brandSlug = brandSlugFromUrl.replace(/-vultlw$/, "")
        brandDisplay = brandSlug.toUpperCase()
        sectionTag = "VU/LT/LW"
        bodyStyleFromSection = "VU/LT/LW"
      } else if (brandSlugFromUrl.endsWith("-4x4")) {
        brandSlug = brandSlugFromUrl.replace(/-4x4$/, "")
        brandDisplay = brandSlug.toUpperCase()
        sectionTag = "4X4"
        driveFromSection = "4X4"
      } else if (brandSlugFromUrl) {
        brandSlug = brandSlugFromUrl
        brandDisplay = brandSlug.replace(/-/g, " ").toUpperCase()
      }
      if (brandSlug) brands.add(brandSlug)
      sectionKeys.add(`${brandSlug}::${sectionTag || "default"}`)
    }

    for (const anchor of section.anchors) {
      const label = stripTags(anchor.labelHtml)
      if (!label) continue

      const { brandSlugFromUrl, modelSlugFromUrl } = extractFromHref(anchor.href)
      // Prefer header brand; fall back to URL brand parent
      let rowBrand = brandDisplay
      let rowSlug = brandSlug
      let rowSection = sectionTag
      let rowBodySection = bodyStyleFromSection
      let rowDriveSection = driveFromSection

      if (!rowSlug && brandSlugFromUrl) {
        if (brandSlugFromUrl.endsWith("-vultlw")) {
          rowSlug = brandSlugFromUrl.replace(/-vultlw$/, "")
          rowBrand = rowSlug.toUpperCase()
          rowSection = "VU/LT/LW"
          rowBodySection = "VU/LT/LW"
        } else if (brandSlugFromUrl.endsWith("-4x4")) {
          rowSlug = brandSlugFromUrl.replace(/-4x4$/, "")
          rowBrand = rowSlug.toUpperCase()
          rowSection = "4X4"
          rowDriveSection = "4X4"
        } else {
          rowSlug = brandSlugFromUrl
          rowBrand = rowSlug.replace(/-/g, " ").toUpperCase()
        }
      }

      const split = splitLabel(label)
      const extracted = extractTrailingTags(split.engine_name)

      let parseStatus: ParseStatus = split.parseStatus
      let warning = split.warning
      if (!rowBrand) {
        parseStatus = "error"
        warning = "Missing brand header"
      }

      rawRows.push({
        id: nextId(),
        brand_display_name: rowBrand,
        brand_slug: rowSlug || brandSlugFromDisplay(rowBrand),
        section_tag: rowSection,
        model_name: split.model_name,
        engine_name: extracted.engine_name,
        displacement: split.engine_name.match(DISPLACEMENT_RE)?.[0] ?? null,
        fuel_type: guessFuel(extracted.engine_name),
        technology: guessTechnology(extracted.engine_name),
        power_output: guessPower(extracted.engine_name),
        variant: extracted.variant,
        body_style: rowBodySection || extracted.body_style,
        drive_type: rowDriveSection || extracted.drive_type,
        parseStatus,
        warning: warning
          ? modelSlugFromUrl
            ? `${warning} (slug: ${modelSlugFromUrl})`
            : warning
          : modelSlugFromUrl
            ? null
            : warning,
        included: parseStatus !== "error",
      })
    }
  }

  // Deduplicate exact logical rows (keep first)
  const seen = new Set<string>()
  const rows: CompatibilityPasteRow[] = []
  let duplicateCount = 0
  for (const row of rawRows) {
    const key = dedupeKey(row)
    if (seen.has(key)) {
      duplicateCount += 1
      continue
    }
    seen.add(key)
    rows.push(row)
  }

  return {
    rows,
    brandCount: brands.size || new Set(rows.map((r) => r.brand_slug)).size,
    sectionCount: sectionKeys.size,
    rawCount: rawRows.length,
    duplicateCount,
    warningCount: rows.filter((r) => r.parseStatus === "warning").length,
    errorCount: rows.filter((r) => r.parseStatus === "error").length,
  }
}
