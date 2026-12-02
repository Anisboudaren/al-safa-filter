import { createReadStream, promises as fs } from "fs"
import path from "path"
import { Readable } from "stream"
import { NextRequest, NextResponse } from "next/server"
import { resolveMediaPath } from "@/lib/media-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const CONTENT_TYPES: Record<string, string> = {
  ".avif": "image/avif",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params
  const relative = segments.join("/")

  // Only serve known file types; settings and anything else stay private.
  const ext = path.extname(relative).toLowerCase()
  const contentType = CONTENT_TYPES[ext]
  if (!contentType) return new NextResponse("Not found", { status: 404 })

  const full = resolveMediaPath(relative)
  if (!full) return new NextResponse("Not found", { status: 404 })

  let stat
  try {
    stat = await fs.stat(full)
  } catch {
    return new NextResponse("Not found", { status: 404 })
  }
  if (!stat.isFile()) return new NextResponse("Not found", { status: 404 })

  // Product image names include an upload timestamp, so they never change: cache for a year.
  const immutable = segments[0] === "products"
  const stream = Readable.toWeb(createReadStream(full)) as ReadableStream

  return new NextResponse(stream, {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(stat.size),
      "Cache-Control": immutable
        ? "public, max-age=31536000, immutable"
        : "public, max-age=3600",
      "Last-Modified": stat.mtime.toUTCString(),
      "X-Content-Type-Options": "nosniff",
    },
  })
}

// HEAD lets pages check whether a file exists before showing a link to it (no file is opened).
export async function HEAD(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params
  const relative = segments.join("/")
  const contentType = CONTENT_TYPES[path.extname(relative).toLowerCase()]
  const full = contentType ? resolveMediaPath(relative) : null
  if (!full) return new NextResponse(null, { status: 404 })
  try {
    const stat = await fs.stat(full)
    if (!stat.isFile()) return new NextResponse(null, { status: 404 })
    return new NextResponse(null, {
      status: 200,
      headers: { "Content-Type": contentType, "Content-Length": String(stat.size), "Cache-Control": "public, max-age=300" },
    })
  } catch {
    return new NextResponse(null, { status: 404 })
  }
}
