// Server-only: reads and writes the settings file on the VPS.
import { DEFAULT_CATALOGUE_PDF_URL, toMediaUrl } from '@/lib/media'
import { readMediaText, saveMediaFile } from '@/lib/media-store'

export { DEFAULT_CATALOGUE_PDF_URL }

const SETTINGS_PATH = 'settings/site.json'

export type SiteSettings = {
  cataloguePdfUrl: string
  catalogueFileName?: string
  updatedAt: string
}

const defaultSettings = (): SiteSettings => ({
  cataloguePdfUrl: DEFAULT_CATALOGUE_PDF_URL,
  updatedAt: '',
})

// Settings change only when an admin uploads a catalogue, so keep them in memory
// and re-read the file at most once a minute.
let cached: { value: SiteSettings; at: number } | null = null
const CACHE_MS = 60_000

export async function getSiteSettings(): Promise<SiteSettings> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value

  let value = defaultSettings()
  const raw = await readMediaText(SETTINGS_PATH)
  if (raw) {
    try {
      const data = JSON.parse(raw) as Partial<SiteSettings>
      if (data.cataloguePdfUrl) {
        value = {
          cataloguePdfUrl: toMediaUrl(data.cataloguePdfUrl),
          catalogueFileName: data.catalogueFileName,
          updatedAt: data.updatedAt || '',
        }
      }
    } catch {
      // Corrupt file: fall back to defaults.
    }
  }

  cached = { value, at: Date.now() }
  return value
}

export async function saveCatalogueSettings(cataloguePdfUrl: string, catalogueFileName: string) {
  const settings: SiteSettings = {
    cataloguePdfUrl,
    catalogueFileName,
    updatedAt: new Date().toISOString(),
  }

  await saveMediaFile(SETTINGS_PATH, JSON.stringify(settings, null, 2))
  cached = { value: settings, at: Date.now() }
  return settings
}
