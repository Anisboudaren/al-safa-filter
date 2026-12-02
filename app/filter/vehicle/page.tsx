"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { useSearchParams } from "next/navigation"
import { Search, Filter, Package, ArrowRight, RefreshCw, Grid, List, ChevronLeft, ChevronRight, X, CheckCircle, Zap, Car } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import Link from "next/link"
import { supabase, type Product, type Brand, type Engine, type Vehicle, type CompatibilityData } from "@/lib/supabase"
import { motion, AnimatePresence } from "framer-motion"
import MobileHeader from "@/components/mobile-header"
import { ProductImage } from "@/components/ProductImage"
import { SharedFooter } from "@/components/shared-footer"
import { useTranslation } from "@/components/language-provider"

const ITEMS_PER_PAGE = 12
const ALL_ENGINES = "__all__"

type BrandVehicle = { id: number; model_name: string; engineName: string }

export default function VehicleFilterPage() {
  const searchParams = useSearchParams()
  const t = useTranslation()
  const [allProducts, setAllProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(false)
  const [brand, setBrand] = useState("")
  const [model, setModel] = useState("")
  const [engine, setEngine] = useState(ALL_ENGINES)
  const [currentPage, setCurrentPage] = useState(1)
  const [hasSearched, setHasSearched] = useState(false)
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
  const [showFilters, setShowFilters] = useState(false)

  const [brands, setBrands] = useState<Brand[]>([])
  const [brandVehicles, setBrandVehicles] = useState<BrandVehicle[]>([])
  const [loadingVehicles, setLoadingVehicles] = useState(false)
  // Brand/model from the link (e.g. coming from the home page), applied once the lists have loaded.
  const pendingParams = useRef<{ brand: string | null; model: string | null; autoSearch: boolean }>({
    brand: null,
    model: null,
    autoSearch: false,
  })

  const availableModels = useMemo(
    () => Array.from(new Set(brandVehicles.map((v) => v.model_name))).sort((a, b) => a.localeCompare(b)),
    [brandVehicles],
  )
  const availableEngines = useMemo(
    () =>
      Array.from(new Set(brandVehicles.filter((v) => v.model_name === model).map((v) => v.engineName)))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [brandVehicles, model],
  )

  const totalCount = allProducts.length
  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE)
  const products = allProducts.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE)
  const selectedBrandLabel = brands.find((b) => b.name === brand)?.display_name || brand

  useEffect(() => {
    const load = async () => {
      const { data, error } = await supabase.from("brands").select("*").order("display_name")
      if (error) {
        console.error("Error fetching brands:", error)
        return
      }
      setBrands(data || [])
    }
    load()
  }, [])

  // Remember brand/model passed in the link.
  useEffect(() => {
    const brandParam = searchParams.get("brand")
    const modelParam = searchParams.get("model")
    if (brandParam) {
      pendingParams.current = { brand: brandParam, model: modelParam, autoSearch: !!modelParam }
    }
  }, [searchParams])

  // Once brands are loaded, apply the brand from the link (case-insensitive: "Renault" = "RENAULT").
  useEffect(() => {
    const wanted = pendingParams.current.brand
    if (!wanted || brands.length === 0) return
    const w = wanted.trim().toLowerCase()
    const names = (b: Brand) => [b.name.toLowerCase(), (b.display_name || "").toLowerCase()]
    const match =
      brands.find((b) => names(b).includes(w)) ||
      brands.find((b) => names(b).some((n) => n.startsWith(w + " "))) ||
      brands.find((b) => names(b).some((n) => n.split(/\s+/).includes(w)))
    pendingParams.current.brand = null
    if (match) setBrand(match.name)
  }, [brands])

  // Load every vehicle of the chosen brand (model + engine), in pages of 1000.
  useEffect(() => {
    setModel("")
    setEngine(ALL_ENGINES)
    setBrandVehicles([])
    if (!brand) return

    let cancelled = false
    const load = async () => {
      setLoadingVehicles(true)
      const rows: BrandVehicle[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("vehicles")
          .select("id, model_name, engines!inner(name, brands!inner(name))")
          .eq("engines.brands.name", brand)
          .order("model_name")
          .range(from, from + 999)
        if (error) {
          console.error("Error fetching vehicles:", error)
          break
        }
        for (const v of data || []) {
          const eng = Array.isArray(v.engines) ? v.engines[0] : v.engines
          rows.push({ id: v.id, model_name: v.model_name, engineName: eng?.name || "" })
        }
        if (!data || data.length < 1000) break
      }
      if (cancelled) return
      setBrandVehicles(rows)
      setLoadingVehicles(false)

      // Apply the model from the link, then search automatically.
      const wantedModel = pendingParams.current.model
      if (wantedModel) {
        const m = rows.find((r) => r.model_name.toLowerCase() === wantedModel.toLowerCase())
        pendingParams.current.model = null
        if (m) setModel(m.model_name)
        else pendingParams.current.autoSearch = false
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [brand])

  // Changing the model resets the engine to "all engines".
  useEffect(() => {
    setEngine(ALL_ENGINES)
  }, [model])

  const fetchProducts = async () => {
    if (!brand || !model) return

    setLoading(true)
    setHasSearched(true)
    setCurrentPage(1)

    // Every vehicle entry for this model (all years/engines), or only the chosen engine.
    const vehicleIds = brandVehicles
      .filter((v) => v.model_name === model && (engine === ALL_ENGINES || v.engineName === engine))
      .map((v) => v.id)

    const found = new Map<number, Product>()
    for (let i = 0; i < vehicleIds.length; i += 150) {
      const { data, error } = await supabase
        .from("product_compatibilities")
        .select("products!inner(*)")
        .in("vehicle_id", vehicleIds.slice(i, i + 150))
      if (error) {
        console.error("Error fetching products:", error)
        continue
      }
      for (const row of data || []) {
        const p = (Array.isArray(row.products) ? row.products[0] : row.products) as Product | undefined
        if (p?.id && !found.has(p.id)) found.set(p.id, p)
      }
    }

    setAllProducts(
      Array.from(found.values()).sort((a, b) => (a.ALSAFA || "").localeCompare(b.ALSAFA || "", undefined, { numeric: true })),
    )
    setLoading(false)
  }

  const handleSearch = () => {
    fetchProducts()
  }

  const clearFilters = () => {
    setBrand("")
    setModel("")
    setEngine(ALL_ENGINES)
    setCurrentPage(1)
    setAllProducts([])
    setHasSearched(false)
  }

  // Auto-search when the link carried brand + model.
  useEffect(() => {
    if (pendingParams.current.autoSearch && brand && model && brandVehicles.length > 0) {
      pendingParams.current.autoSearch = false
      fetchProducts()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand, model, brandVehicles])

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-gray-100 overflow-x-hidden">
      <MobileHeader />
      
      {/* Hero Search Section */}
      <section className="py-12 bg-gradient-to-r from-blue-500 to-blue-600 pt-24 sm:pt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center mb-8"
          >
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
              {t.searchByVehicle}
            </h2>
            <p className="text-xl text-blue-100 max-w-2xl mx-auto">
              {t.findPerfectFilterForVehicle}
            </p>
          </motion.div>

          {/* Search Bar */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="max-w-4xl mx-auto"
          >
            <Card className="shadow-2xl border-0 bg-white/95 backdrop-blur-sm">
              <CardContent className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-700">{t.brand}</label>
                    <Select value={brand} onValueChange={setBrand}>
                      <SelectTrigger className="h-12 text-lg rounded-xl border-2 focus:border-blue-500 focus:ring-blue-500">
                        <SelectValue placeholder={t.selectBrand}>{brand ? selectedBrandLabel : undefined}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {brands.map((brandOption) => (
                          <SelectItem key={brandOption.name} value={brandOption.name}>
                            {brandOption.display_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-700">{t.model}</label>
                    <Select value={model} onValueChange={setModel} disabled={!brand || loadingVehicles}>
                      <SelectTrigger className="h-12 text-lg rounded-xl border-2 focus:border-blue-500 focus:ring-blue-500">
                        <SelectValue placeholder={loadingVehicles ? "…" : t.selectModel}>{model || undefined}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {availableModels.map((modelOption) => (
                          <SelectItem key={modelOption} value={modelOption}>
                            {modelOption}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-700">{t.engine}</label>
                    <Select value={engine} onValueChange={setEngine} disabled={!model}>
                      <SelectTrigger className="h-12 text-lg rounded-xl border-2 focus:border-blue-500 focus:ring-blue-500">
                        <SelectValue placeholder={t.selectEngine}>
                          {engine === ALL_ENGINES ? t.selectEngine : engine}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL_ENGINES}>{t.allEngines}</SelectItem>
                        {availableEngines.map((engineOption) => (
                          <SelectItem key={engineOption} value={engineOption}>
                            {engineOption}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
                    <Button
                      onClick={() => setShowFilters(!showFilters)}
                      variant="outline"
                      className="h-12 px-6 rounded-xl border-2 border-blue-200 hover:border-blue-300"
                    >
                      <Filter className="h-5 w-5 mr-2" />
                      {t.advancedFilters}
                    </Button>
                  </motion.div>

                  <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
                    <Button
                      onClick={handleSearch}
                      className="h-12 px-8 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transition-all duration-300"
                      disabled={loading || !brand || !model}
                    >
                      {loading ? (
                        <motion.div
                          animate={{ rotate: 360 }}
                          transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                        >
                          <RefreshCw className="h-5 w-5 mr-2" />
                        </motion.div>
                      ) : (
                        <>
                          <Search className="h-5 w-5 mr-2" />
                          {t.searchButton}
                        </>
                      )}
                    </Button>
                  </motion.div>
                </div>

                <p className="text-sm text-gray-500 text-center mt-4">
                  {t.selectBrandModelDescription}
                </p>

                {/* {t.advancedFilters} */}
                <AnimatePresence>
                  {showFilters && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.3 }}
                      className="mt-6 pt-6 border-t border-gray-200"
                    >
                      <div className="flex justify-end">
                        <Button
                          variant="outline"
                          onClick={clearFilters}
                          className="rounded-xl border-2 border-gray-300 hover:border-gray-400"
                        >
                          <X className="h-4 w-4 mr-2" />
                          {t.clearFilters}
                        </Button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </section>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {!hasSearched ? (
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center py-20"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.6, delay: 0.2, type: "spring" }}
              className="w-24 h-24 bg-gradient-to-br from-blue-100 to-blue-200 rounded-3xl flex items-center justify-center mx-auto mb-8"
            >
              <Car className="h-12 w-12 text-blue-600" />
            </motion.div>
            <h3 className="text-3xl font-bold text-gray-900 mb-4">{t.searchByVehicle}</h3>
            <p className="text-lg text-gray-600 mb-8 max-w-2xl mx-auto">
              {t.chooseSearchMethod}
            </p>
            <motion.div
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
            >
              <Button
                onClick={handleSearch}
                size="lg"
                className="bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white font-semibold px-8 py-4 rounded-xl shadow-lg hover:shadow-xl transition-all duration-300"
              >
                <Zap className="h-5 w-5 mr-2" />
                {t.startSearch}
              </Button>
            </motion.div>
          </motion.div>
        ) : (
          <>
            {/* Results Summary and Controls */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-8 gap-4"
            >
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <CheckCircle className="h-5 w-5 text-blue-500" />
                  <p className="text-lg font-medium text-gray-900">
                    {loading ? t.searchingInProgress : `${totalCount} ${t.filtersFound}`}
                  </p>
                </div>
                {totalPages > 1 && (
                  <Badge variant="outline" className="text-sm">
                    {t.pageOf.replace('{current}', currentPage.toString()).replace('{total}', totalPages.toString())}
                  </Badge>
                )}
              </div>

              {/* View Mode Toggle */}
              <div className="flex items-center gap-2">
                <Button
                  variant={viewMode === "grid" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setViewMode("grid")}
                  className="rounded-lg"
                >
                  <Grid className="h-4 w-4" />
                </Button>
                <Button
                  variant={viewMode === "list" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setViewMode("list")}
                  className="rounded-lg"
                >
                  <List className="h-4 w-4" />
                </Button>
              </div>
            </motion.div>

            {/* Products Grid */}
            {loading ? (
              <div className={`grid gap-6 ${viewMode === "grid" ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" : "grid-cols-1"}`}>
                {Array.from({ length: 8 }).map((_, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: i * 0.1 }}
                  >
                    <Card className="h-64 bg-white shadow-lg border-0 rounded-2xl overflow-hidden">
                      <CardHeader className="pb-3">
                        <Skeleton className="h-4 w-3/4 rounded-lg" />
                        <Skeleton className="h-3 w-1/2 rounded-lg" />
                      </CardHeader>
                      <CardContent>
                        <Skeleton className="h-32 w-full mb-4 rounded-xl" />
                        <Skeleton className="h-3 w-full mb-2 rounded-lg" />
                        <Skeleton className="h-3 w-2/3 rounded-lg" />
                      </CardContent>
                    </Card>
                  </motion.div>
                ))}
              </div>
            ) : products.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className="text-center py-16"
              >
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.6, delay: 0.2, type: "spring" }}
                  className="w-20 h-20 bg-gradient-to-br from-gray-100 to-gray-200 rounded-3xl flex items-center justify-center mx-auto mb-6"
                >
                  <Car className="h-10 w-10 text-gray-400" />
                </motion.div>
                <h3 className="text-2xl font-bold text-gray-900 mb-3">{t.noFiltersFound}</h3>
                <p className="text-gray-600 mb-6 max-w-md mx-auto">
                  {t.tryDifferentCriteria}
                </p>
                <motion.div
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <Button
                    onClick={clearFilters}
                    variant="outline"
                    className="rounded-xl border-2 border-blue-200 hover:border-blue-300 hover:bg-blue-50"
                  >
                    <X className="h-4 w-4 mr-2" />
                    Nouvelle recherche
                  </Button>
                </motion.div>
              </motion.div>
            ) : (
              <div className={`grid gap-6 ${viewMode === "grid" ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" : "grid-cols-1"}`}>
                <AnimatePresence>
                  {products.map((product, index) => (
                    <motion.div
                      key={`${product.ALSAFA}-${index}`}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -20 }}
                      transition={{ duration: 0.3, delay: index * 0.05 }}
                      whileHover={{ y: -5, scale: 1.02 }}
                      className="group"
                    >
                      <Link href={`/product/${encodeURIComponent(product.ALSAFA || "unknown")}`}>
                        <Card className="h-full hover:shadow-2xl transition-all duration-300 cursor-pointer border-0 bg-white group-hover:bg-gradient-to-br group-hover:from-blue-50 group-hover:to-blue-100 rounded-2xl overflow-hidden">
                          <CardHeader className="pb-3">
                            <CardTitle className="text-lg font-bold text-gray-900 line-clamp-2 group-hover:text-blue-600 transition-colors duration-300">
                              {product.ALSAFA || "Produit Inconnu"}
                            </CardTitle>
                            <div className="flex flex-wrap gap-1 mt-2">
                              {product.REF_ORG && (
                                <Badge variant="secondary" className="text-xs bg-orange-100 text-orange-700">
                                  {product.REF_ORG}
                                </Badge>
                              )}
                              {product.SAFI && (
                                <Badge variant="outline" className="text-xs border-orange-200 text-orange-700">
                                  SAFI: {product.SAFI}
                                </Badge>
                              )}
                              {product.filtration_system && (
                                <Badge variant="outline" className="text-xs border-blue-200 text-blue-700">
                                  {product.filtration_system}
                                </Badge>
                              )}
                            </div>
                          </CardHeader>
                          <CardContent>
                            <div className="w-full h-40 bg-white rounded-xl mb-4 overflow-hidden border border-gray-100 group-hover:border-blue-200 transition-all duration-300">
                              <ProductImage
                                alsafa={product.ALSAFA}
                                imageUrl={product.image_url}
                                alt={product.ALSAFA || "Image produit"}
                                containerClassName="w-full h-full"
                                className="group-hover:scale-105 transition-transform duration-300 p-2"
                                fallbackClassName="bg-gradient-to-br from-gray-100 to-gray-200 group-hover:from-blue-100 group-hover:to-blue-200"
                              />
                            </div>

                            <div className="space-y-3 text-sm">
                              {(product.Ext || product.Int || product.H) && (
                                <div>
                                  <span className="text-gray-600 font-semibold block mb-2">Dimensions:</span>
                                  <div className="flex flex-wrap gap-2 text-xs">
                                    {product.Ext && (
                                      <Badge variant="outline" className="border-blue-200 text-blue-700">
                                        Ext: {product.Ext}
                                      </Badge>
                                    )}
                                    {product.Int && (
                                      <Badge variant="outline" className="border-blue-200 text-blue-700">
                                        Int: {product.Int}
                                      </Badge>
                                    )}
                                    {product.H && (
                                      <Badge variant="outline" className="border-blue-200 text-blue-700">
                                        H: {product.H}
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                              )}

                              {product.divers_vehicules && (
                                <div>
                                  <span className="text-gray-600 font-semibold block mb-1">Compatible:</span>
                                  <p className="text-xs text-gray-700 line-clamp-2">{product.divers_vehicules}</p>
                                </div>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      </Link>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className="flex justify-center items-center gap-3 mt-12"
              >
                <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
                  <Button
                    variant="outline"
                    onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                    disabled={currentPage === 1}
                    className="rounded-xl border-2 border-blue-200 hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50"
                  >
                    <ChevronLeft className="h-4 w-4 mr-2" />
                    Précédent
                  </Button>
                </motion.div>

                <div className="flex gap-2">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let pageNum
                    if (totalPages <= 5) {
                      pageNum = i + 1
                    } else if (currentPage <= 3) {
                      pageNum = i + 1
                    } else if (currentPage >= totalPages - 2) {
                      pageNum = totalPages - 4 + i
                    } else {
                      pageNum = currentPage - 2 + i
                    }

                    return (
                      <motion.div
                        key={pageNum}
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.9 }}
                      >
                        <Button
                          variant={currentPage === pageNum ? "default" : "outline"}
                          size="sm"
                          onClick={() => setCurrentPage(pageNum)}
                          className={`rounded-xl ${
                            currentPage === pageNum
                              ? "bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white shadow-lg"
                              : "border-2 border-blue-200 hover:border-blue-300 hover:bg-blue-50"
                          }`}
                        >
                          {pageNum}
                        </Button>
                      </motion.div>
                    )
                  })}
                </div>

                <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
                  <Button
                    variant="outline"
                    onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    className="rounded-xl border-2 border-blue-200 hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50"
                  >
                    Suivant
                    <ChevronRight className="h-4 w-4 ml-2" />
                  </Button>
                </motion.div>
              </motion.div>
            )}
          </>
        )}
      </main>
      
      <SharedFooter />
    </div>
  )
}
