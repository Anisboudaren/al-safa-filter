"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { adminFetch } from "@/lib/admin-fetch"
import {
  parseCompatibilityHtml,
} from "@/lib/compatibility-html-parser"
import type { CompatibilityPasteRow } from "@/lib/compatibility-paste-parser"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import {
  ArrowLeft,
  CheckSquare,
  ClipboardPaste,
  Loader2,
  Square,
  Trash2,
  Upload,
  AlertTriangle,
} from "lucide-react"

export default function CompatibilityHtmlImportPage() {
  const router = useRouter()
  const [user, setUser] = useState<{ email?: string } | null>(null)
  const [authLoading, setAuthLoading] = useState(true)

  const [html, setHtml] = useState("")
  const [productId, setProductId] = useState("")
  const [rows, setRows] = useState<CompatibilityPasteRow[]>([])
  const [parsed, setParsed] = useState(false)
  const [parseMeta, setParseMeta] = useState<{
    rawCount: number
    duplicateCount: number
    brandCount: number
    sectionCount: number
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [importSummary, setImportSummary] = useState<string | null>(null)

  useEffect(() => {
    const check = async () => {
      const {
        data: { user: u },
      } = await supabase.auth.getUser()
      if (!u) {
        router.push("/admin/login")
        return
      }
      setUser(u)
      setAuthLoading(false)
    }
    check()
  }, [router])

  const stats = useMemo(() => {
    const included = rows.filter((r) => r.included)
    return {
      total: rows.length,
      included: included.length,
      warnings: rows.filter((r) => r.parseStatus === "warning").length,
      errors: rows.filter((r) => r.parseStatus === "error").length,
      brands: new Set(rows.map((r) => r.brand_slug).filter(Boolean)).size,
      includedErrors: included.filter((r) => r.parseStatus === "error").length,
    }
  }, [rows])

  const handleParse = () => {
    setError(null)
    setImportSummary(null)
    if (!html.trim()) {
      setError("Paste the accordion HTML first (copy #ngb-accordion-item-*-collapse or .accordion-body)")
      setRows([])
      setParsed(false)
      setParseMeta(null)
      return
    }

    const result = parseCompatibilityHtml(html)
    setRows(result.rows)
    setParseMeta({
      rawCount: result.rawCount,
      duplicateCount: result.duplicateCount,
      brandCount: result.brandCount,
      sectionCount: result.sectionCount,
    })
    setParsed(true)
    if (result.rows.length === 0) {
      setError("No vehicles found. Make sure you pasted the accordion HTML with <h4> brand blocks and <a> links.")
    }
  }

  const updateRow = (id: string, patch: Partial<CompatibilityPasteRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  const removeRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id))
  }

  const toggleAll = (included: boolean) => {
    setRows((prev) =>
      prev.map((r) => (r.parseStatus === "error" ? { ...r, included: false } : { ...r, included })),
    )
  }

  const canImport =
    Boolean(productId.trim()) &&
    stats.included > 0 &&
    stats.includedErrors === 0 &&
    !importing

  const handleImport = async () => {
    if (!canImport) return
    setImporting(true)
    setError(null)
    setImportSummary(null)

    const payloadRows = rows
      .filter((r) => r.included)
      .map((r) => ({
        brand_display_name: r.brand_display_name,
        section_tag: r.section_tag,
        model_name: r.model_name,
        engine_name: r.engine_name,
        displacement: r.displacement,
        fuel_type: r.fuel_type,
        technology: r.technology,
        power_output: r.power_output,
        variant: r.variant,
        body_style: r.body_style,
        drive_type: r.drive_type,
      }))

    try {
      const res = await adminFetch("/api/compatibility/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: Number(productId),
          rows: payloadRows,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || data.details || "Import failed")
      }
      const c = data.counts
      setImportSummary(
        `Created ${c.brands_created} brands, ${c.engines_created} engines, ${c.vehicles_created} vehicles. Linked ${c.links_created}, skipped ${c.links_skipped} duplicates${c.rows_failed ? `, ${c.rows_failed} failed` : ""}.`,
      )
    } catch (err: any) {
      setError(err?.message || "Import failed")
    } finally {
      setImporting(false)
    }
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center text-white">
        <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      <header className="bg-gray-800 border-b border-gray-700">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button
              variant="outline"
              onClick={() => router.push("/admin/dashboard")}
              className="border-orange-500 text-orange-500 hover:bg-orange-500 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Dashboard
            </Button>
            <h1 className="text-lg font-semibold">HTML Compatibility Parser (Test)</h1>
          </div>
          <span className="text-sm text-gray-400">{user?.email}</span>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <Card className="bg-gray-800 border-gray-700">
          <CardHeader>
            <CardTitle className="text-white flex items-center gap-2">
              <ClipboardPaste className="h-5 w-5 text-orange-500" />
              Paste catalogue accordion HTML
            </CardTitle>
            <p className="text-sm text-gray-400 mt-2">
              On the source site, open DevTools → select{" "}
              <code className="text-orange-300">#ngb-accordion-item-*-collapse</code> or{" "}
              <code className="text-orange-300">.accordion-body</code> → Copy outerHTML → paste here.
              Vehicles stay unglued because each lives in its own <code className="text-orange-300">&lt;li&gt;&lt;a&gt;</code>.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label className="text-gray-300">Accordion HTML</Label>
              <Textarea
                value={html}
                onChange={(e) => setHtml(e.target.value)}
                placeholder={`<div ngbaccordionbody class="accordion-body">\n  <div><h4>DACIA</h4><ul><li><a href="...">DOKKER 1,6 LPG</a></li></ul></div>\n</div>`}
                className="min-h-[200px] font-mono text-xs bg-gray-900 border-gray-600 text-white"
                disabled={importing}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-gray-300">Product ID (optional — only needed to import)</Label>
                <Input
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  placeholder="e.g. 123"
                  className="bg-gray-900 border-gray-600 text-white"
                  disabled={importing}
                />
                <p className="text-xs text-gray-500">
                  Leave empty to only test parsing. Set a product id to link rows after preview.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={handleParse}
                disabled={importing || !html.trim()}
                className="bg-orange-500 hover:bg-orange-600 text-white"
              >
                Parse HTML preview
              </Button>
              {parsed && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => toggleAll(true)}
                    disabled={importing}
                    className="border-gray-500 bg-gray-700 text-white hover:bg-gray-600 hover:text-white"
                  >
                    <CheckSquare className="h-4 w-4 mr-2" />
                    Include all
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => toggleAll(false)}
                    disabled={importing}
                    className="border-gray-500 bg-gray-700 text-white hover:bg-gray-600 hover:text-white"
                  >
                    <Square className="h-4 w-4 mr-2" />
                    Exclude all
                  </Button>
                </>
              )}
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-red-300 text-sm">
                {error}
              </div>
            )}
            {importSummary && (
              <div className="rounded-lg border border-green-500/40 bg-green-500/10 p-3 text-green-300 text-sm">
                {importSummary}
              </div>
            )}
          </CardContent>
        </Card>

        {parsed && (
          <Card className="bg-gray-800 border-gray-700">
            <CardHeader>
              <CardTitle className="text-white text-lg">Preview</CardTitle>
              <div className="flex flex-wrap gap-2 mt-2">
                <Badge variant="secondary">{stats.total} unique rows</Badge>
                <Badge variant="secondary">{stats.brands} brands</Badge>
                <Badge variant="secondary">{stats.included} included</Badge>
                {parseMeta && (
                  <>
                    <Badge className="bg-blue-500/20 text-blue-300 border-blue-500/40">
                      {parseMeta.rawCount} raw links
                    </Badge>
                    <Badge className="bg-purple-500/20 text-purple-300 border-purple-500/40">
                      {parseMeta.duplicateCount} duplicates removed
                    </Badge>
                    <Badge className="bg-blue-500/20 text-blue-300 border-blue-500/40">
                      {parseMeta.sectionCount} sections
                    </Badge>
                  </>
                )}
                <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/40">
                  {stats.warnings} warnings
                </Badge>
                <Badge className="bg-red-500/20 text-red-300 border-red-500/40">
                  {stats.errors} errors
                </Badge>
              </div>
              {parseMeta && parseMeta.duplicateCount > 0 && (
                <div className="flex items-start gap-2 mt-3 text-amber-200 text-sm">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  Exact duplicate labels under the same brand/section were collapsed automatically.
                </div>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="overflow-x-auto rounded-lg border border-gray-700">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-900 text-gray-300">
                    <tr>
                      <th className="p-2">Inc</th>
                      <th className="p-2">Brand</th>
                      <th className="p-2">Section</th>
                      <th className="p-2">Model</th>
                      <th className="p-2">Engine</th>
                      <th className="p-2">Body</th>
                      <th className="p-2">Drive</th>
                      <th className="p-2">Status</th>
                      <th className="p-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr
                        key={row.id}
                        className={`border-t border-gray-700 ${
                          row.parseStatus === "error"
                            ? "bg-red-950/30"
                            : row.parseStatus === "warning"
                              ? "bg-amber-950/20"
                              : ""
                        }`}
                      >
                        <td className="p-2">
                          <input
                            type="checkbox"
                            checked={row.included}
                            disabled={row.parseStatus === "error" || importing}
                            onChange={(e) => updateRow(row.id, { included: e.target.checked })}
                          />
                        </td>
                        <td className="p-2 min-w-[100px]">
                          <Input
                            value={row.brand_display_name}
                            onChange={(e) =>
                              updateRow(row.id, { brand_display_name: e.target.value })
                            }
                            className="h-8 text-xs bg-gray-900 border-gray-600 text-white"
                          />
                        </td>
                        <td className="p-2 min-w-[90px]">
                          <Input
                            value={row.section_tag}
                            onChange={(e) => updateRow(row.id, { section_tag: e.target.value })}
                            className="h-8 text-xs bg-gray-900 border-gray-600 text-white"
                          />
                        </td>
                        <td className="p-2 min-w-[140px]">
                          <Input
                            value={row.model_name}
                            onChange={(e) => updateRow(row.id, { model_name: e.target.value })}
                            className="h-8 text-xs bg-gray-900 border-gray-600 text-white"
                          />
                        </td>
                        <td className="p-2 min-w-[140px]">
                          <Input
                            value={row.engine_name}
                            onChange={(e) => updateRow(row.id, { engine_name: e.target.value })}
                            className="h-8 text-xs bg-gray-900 border-gray-600 text-white"
                          />
                        </td>
                        <td className="p-2 min-w-[90px]">
                          <Input
                            value={row.body_style}
                            onChange={(e) => updateRow(row.id, { body_style: e.target.value })}
                            className="h-8 text-xs bg-gray-900 border-gray-600 text-white"
                          />
                        </td>
                        <td className="p-2 min-w-[80px]">
                          <Input
                            value={row.drive_type}
                            onChange={(e) => updateRow(row.id, { drive_type: e.target.value })}
                            className="h-8 text-xs bg-gray-900 border-gray-600 text-white"
                          />
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          <Badge
                            className={
                              row.parseStatus === "ok"
                                ? "bg-green-500/20 text-green-300"
                                : row.parseStatus === "warning"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-red-500/20 text-red-300"
                            }
                          >
                            {row.parseStatus}
                          </Badge>
                          {row.warning && (
                            <p className="text-[10px] text-gray-400 mt-1 max-w-[160px]">{row.warning}</p>
                          )}
                        </td>
                        <td className="p-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => removeRow(row.id)}
                            disabled={importing}
                            className="text-red-400 hover:text-red-300"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Button
                onClick={handleImport}
                disabled={!canImport}
                size="lg"
                className="bg-orange-500 hover:bg-orange-600 text-white"
              >
                {importing ? (
                  <>
                    <Loader2 className="h-5 w-5 mr-2 animate-spin" />
                    Importing…
                  </>
                ) : (
                  <>
                    <Upload className="h-5 w-5 mr-2" />
                    Import {stats.included} rows to product #{productId || "?"}
                  </>
                )}
              </Button>
              {!productId.trim() && (
                <p className="text-sm text-gray-400">
                  Enter a product ID above to enable import. Parsing/preview works without it.
                </p>
              )}
              {stats.includedErrors > 0 && (
                <p className="text-red-400 text-sm">Fix or exclude error rows before importing.</p>
              )}
            </CardContent>
          </Card>
        )}

        <p className="text-sm text-gray-500">
          Same HTML parser is used in each product&apos;s Compatibility Manager (Paste Compatibility List). This page is for standalone testing.{" "}
          <Link href="/admin/dashboard" className="text-orange-400 hover:underline">
            Back to dashboard
          </Link>
        </p>
      </main>
    </div>
  )
}
