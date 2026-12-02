import { describe, expect, it } from "vitest"
import { matchDimensions, parseMillimetres } from "./dimension-search"

const items = [
  { id: 1, Ext: "77", Int: "M18x1,5", H: "90" },
  { id: 2, Ext: "79", Int: "M20x1,5", H: "75" },
  { id: 3, Ext: "152", Int: "92", H: "48" },
  { id: 4, Ext: "190/138", Int: "81/F", H: "120" },
  { id: 5, Ext: "150", Int: "M 20x1,5", H: "91" },
]
const ids = (q: Parameters<typeof matchDimensions>[1]) => matchDimensions(items, q).map((m) => m.item.id)

describe("matchDimensions", () => {
  it("matches numbers exactly first, then within 2 mm", () => {
    const r = matchDimensions(items, { Ext: "77" })
    expect(r.map((m) => [m.item.id, m.exact])).toEqual([[1, true], [2, false]])
  })

  it("does not treat 52 as a substring of 152", () => {
    expect(ids({ Ext: "52" })).toEqual([])
  })

  it("matches either value of a two-value cell", () => {
    expect(ids({ Ext: "138" })).toEqual([4])
  })

  it("matches threads exactly, ignoring spaces and commas", () => {
    expect(ids({ Int: "M20x1.5" })).toEqual([2, 5])
    expect(ids({ Int: "M18x1,5" })).toEqual([1])
  })

  it("never matches a number against a thread", () => {
    expect(ids({ Int: "20" })).toEqual([])
  })

  it("reads the diameter in '81/F' (closed end)", () => {
    expect(ids({ Int: "81" })).toEqual([4])
  })

  it("requires every given dimension", () => {
    expect(ids({ Ext: "77", H: "90" })).toEqual([1])
    expect(ids({ Ext: "150", H: "90" })).toEqual([5])
  })

  it("parses millimetres", () => {
    expect(parseMillimetres("150 mm")).toBe(150)
    expect(parseMillimetres("92,5")).toBe(92.5)
    expect(parseMillimetres("M20")).toBe(null)
  })
})
