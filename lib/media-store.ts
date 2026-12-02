// Server-only: uses the filesystem. Do not import from client components.
import { promises as fs } from "fs"
import os from "os"
import path from "path"
import { mediaPath } from "@/lib/media"

/** Folder on the server that holds all media. Kept outside the app folder so deploys never touch it. */
export const MEDIA_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.MEDIA_DIR || path.join(/*turbopackIgnore: true*/ os.homedir(), "al-safa-media"))

/** Resolve a relative media path to an absolute file path, refusing anything outside MEDIA_DIR. */
export function resolveMediaPath(relativePath: string): string | null {
  const clean = relativePath.replace(/\\/g, "/").replace(/^\/+/, "")
  if (!clean || clean.split("/").some((part) => part === ".." || part === "")) return null
  const full = path.resolve(/*turbopackIgnore: true*/ MEDIA_DIR, clean)
  if (full !== MEDIA_DIR && !full.startsWith(MEDIA_DIR + path.sep)) return null
  return full
}

/** Write a file under MEDIA_DIR and return its public URL (/media/...). */
export async function saveMediaFile(relativePath: string, data: Buffer | string): Promise<string> {
  const full = resolveMediaPath(relativePath)
  if (!full) throw new Error(`Invalid media path: ${relativePath}`)
  await fs.mkdir(path.dirname(full), { recursive: true })
  const tmp = `${full}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(tmp, data)
  await fs.rename(tmp, full)
  return mediaPath(relativePath)
}

export async function readMediaText(relativePath: string): Promise<string | null> {
  const full = resolveMediaPath(relativePath)
  if (!full) return null
  try {
    return await fs.readFile(full, "utf8")
  } catch {
    return null
  }
}
