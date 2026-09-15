import { describe, expect, it } from "vitest"
import { extractAccordionSections, parseCompatibilityHtml } from "./compatibility-html-parser"

const SAMPLE = `
<div ngbaccordionbody="" class="accordion-body d-flex flex-column gap-4">
  <div>
    <h4 translate="no" class="fw-medium mb-1"> DACIA </h4>
    <ul class="p-0">
      <li><a href="/fr-FR/directory-list/application/brand/dacia/xxx/model/dokker-16-lpg/yyy"> DOKKER 1,6 LPG <!----></a></li>
      <li><a href="/fr-FR/directory-list/application/brand/dacia/xxx/model/dokker-16-lpg/zzz"> DOKKER 1,6 LPG <!----></a></li>
      <li><a href="/fr-FR/directory-list/application/brand/dacia/xxx/model/duster-ii-16-sce-115-4x4/yyy"> DUSTER II 1,6 SCE 115 4X4 <!----></a></li>
    </ul>
  </div>
  <div>
    <h4 translate="no" class="fw-medium mb-1"> DACIA VU/LT/LW </h4>
    <ul class="p-0">
      <li><a href="/fr-FR/directory-list/application/brand/dacia-vultlw/xxx/model/dokker-express-ii-16-lpg/yyy"> DOKKER EXPRESS II 1,6 LPG <!----></a></li>
      <li><a href="/fr-FR/directory-list/application/brand/dacia-vultlw/xxx/model/duster-ii-16-sce-115-4x4/yyy"> DUSTER II 1,6 SCE 115 4X4 <!----></a></li>
    </ul>
  </div>
  <div>
    <h4> KIA 4X4 </h4>
    <ul>
      <li><a href="/brand/kia-4x4/x/model/sportage-16-gdi/y"> SPORTAGE 1,6 GDI </a></li>
    </ul>
  </div>
  <div>
    <h4> INFINITI </h4>
    <ul>
      <li><a href="/brand/infiniti/x/model/fx-35/y"> FX 35 </a></li>
    </ul>
  </div>
</div>
`

describe("extractAccordionSections", () => {
  it("finds brand h4 blocks", () => {
    const sections = extractAccordionSections(SAMPLE)
    expect(sections.length).toBe(4)
    expect(strip(sections[0].headerHtml)).toContain("DACIA")
    expect(sections[0].anchors).toHaveLength(3)
  })
})

describe("parseCompatibilityHtml", () => {
  it("separates DACIA and DACIA VU/LT/LW and dedupes", () => {
    const result = parseCompatibilityHtml(SAMPLE)
    expect(result.duplicateCount).toBe(1) // duplicate DOKKER 1,6 LPG
    expect(result.brandCount).toBeGreaterThanOrEqual(2)

    const passengerDokker = result.rows.find(
      (r) => r.model_name === "DOKKER" && r.section_tag === "",
    )
    expect(passengerDokker?.engine_name).toBe("1,6 LPG")
    expect(passengerDokker?.brand_display_name).toBe("DACIA")

    const vu = result.rows.find((r) => r.model_name.includes("DOKKER EXPRESS"))
    expect(vu?.section_tag).toBe("VU/LT/LW")
    expect(vu?.body_style).toBe("VU/LT/LW")
    expect(vu?.brand_display_name).toBe("DACIA")

    const duster4x4 = result.rows.find(
      (r) => r.model_name === "DUSTER II" && r.section_tag === "" && r.drive_type === "4X4",
    )
    expect(duster4x4?.engine_name).toBe("1,6 SCE 115")
  })

  it("maps KIA 4X4 section drive_type", () => {
    const result = parseCompatibilityHtml(SAMPLE)
    const sportage = result.rows.find((r) => r.model_name === "SPORTAGE")
    expect(sportage?.brand_display_name).toBe("KIA")
    expect(sportage?.section_tag).toBe("4X4")
    expect(sportage?.drive_type).toBe("4X4")
  })

  it("handles Infiniti without classic displacement", () => {
    const result = parseCompatibilityHtml(SAMPLE)
    const fx = result.rows.find((r) => r.model_name === "FX")
    expect(fx?.engine_name).toBe("35")
    expect(fx?.parseStatus).toBe("warning")
  })
})

function strip(html: string) {
  return html.replace(/<[^>]+>/g, "").trim()
}
