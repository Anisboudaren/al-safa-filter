// Files (product images, catalogue PDFs, certificates, site settings) live on the VPS
// and are served by app/media/[...path]/route.ts at /media/<path>.
// Old Vercel Blob URLs stored in the database are rewritten to the same path under /media.

export const MEDIA_URL_PREFIX = "/media"

const BLOB_HOST_SUFFIX = ".public.blob.vercel-storage.com"

/** Turn a stored file URL into one served by this site. Leaves other URLs untouched. */
export function toMediaUrl(url: string | null | undefined): string {
  if (!url) return ""
  try {
    const parsed = new URL(url)
    if (parsed.hostname.endsWith(BLOB_HOST_SUFFIX)) {
      return `${MEDIA_URL_PREFIX}${parsed.pathname}`
    }
  } catch {
    // Relative or malformed URL: return as is.
  }
  return url
}

/** Encode each path segment, keeping slashes. */
export function mediaPath(...segments: string[]): string {
  const parts = segments.join("/").split("/").filter(Boolean).map(encodeURIComponent)
  return `${MEDIA_URL_PREFIX}/${parts.join("/")}`
}

/** Public catalogue link used when no catalogue has been uploaded through the admin page. */
export const DEFAULT_CATALOGUE_PDF_URL = mediaPath("catalogue", "CATALOGUE 2025  .pdf")

/** Lowercase letters and digits only, matching the names in /media/legacy/. */
export function legacyImageKey(alsafa: string): string {
  return alsafa.toLowerCase().replace(/[^a-z0-9]/g, "")
}
