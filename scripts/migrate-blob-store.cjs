/**
 * Copy all blobs from OLD store → NEW store (same pathnames).
 * Never deletes from the old store.
 *
 * Usage:
 *   OLD_BLOB_READ_WRITE_TOKEN=... NEW_BLOB_READ_WRITE_TOKEN=... node scripts/migrate-blob-store.mjs
 *
 * Or place tokens in scripts/.old-blob-token.txt and scripts/.new-blob-token.txt
 */
const fs = require("fs")
const path = require("path")
const { list, put, head } = require("@vercel/blob")

const ROOT = path.join(__dirname, "..")
const MAPPING_PATH = path.join(__dirname, "blob-migration-mapping.json")
const PROGRESS_PATH = path.join(__dirname, "blob-migration-progress.json")

function readToken(envName, fileName) {
  if (process.env[envName]?.trim()) return process.env[envName].trim()
  const filePath = path.join(__dirname, fileName)
  if (fs.existsSync(filePath)) return fs.readFileSync(filePath, "utf8").trim()
  return null
}

function guessContentType(pathname) {
  const ext = path.extname(pathname).toLowerCase()
  const map = {
    ".avif": "image/avif",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".pdf": "application/pdf",
    ".json": "application/json",
    ".txt": "text/plain",
    ".svg": "image/svg+xml",
  }
  return map[ext] || "application/octet-stream"
}

async function listAll(token) {
  const blobs = []
  let cursor
  do {
    const page = await list({ token, cursor, limit: 1000 })
    blobs.push(...page.blobs)
    cursor = page.hasMore ? page.cursor : undefined
  } while (cursor)
  return blobs
}

async function existsOnNew(pathname, token) {
  try {
    await head(pathname, { token })
    return true
  } catch {
    return false
  }
}

async function main() {
  const oldToken =
    readToken("OLD_BLOB_READ_WRITE_TOKEN", ".old-blob-token.txt") ||
    readToken("Alsafa_READ_WRITE_TOKEN", ".old-blob-token.txt")
  const newToken = readToken("NEW_BLOB_READ_WRITE_TOKEN", ".new-blob-token.txt")

  if (!oldToken || !newToken) {
    console.error("Missing OLD and/or NEW blob tokens")
    process.exit(1)
  }

  console.log("Listing old store…")
  const oldBlobs = await listAll(oldToken)
  console.log(`Found ${oldBlobs.length} blobs on old store`)

  let mapping = []
  if (fs.existsSync(MAPPING_PATH)) {
    mapping = JSON.parse(fs.readFileSync(MAPPING_PATH, "utf8"))
  }
  const done = new Set(mapping.map((m) => m.pathname))

  let copied = 0
  let skipped = 0
  let failed = 0

  for (let i = 0; i < oldBlobs.length; i++) {
    const blob = oldBlobs[i]
    const pathname = blob.pathname
    const label = `[${i + 1}/${oldBlobs.length}] ${pathname}`

    if (done.has(pathname)) {
      skipped += 1
      continue
    }

    try {
      if (await existsOnNew(pathname, newToken)) {
        // Already on new store — resolve URL via head
        const meta = await head(pathname, { token: newToken })
        mapping.push({
          pathname,
          oldUrl: blob.url,
          newUrl: meta.url,
          skippedExisting: true,
        })
        done.add(pathname)
        skipped += 1
        if (skipped % 50 === 0 || i === oldBlobs.length - 1) {
          fs.writeFileSync(MAPPING_PATH, JSON.stringify(mapping, null, 2))
        }
        console.log(`${label} — already exists, mapped`)
        continue
      }

      const res = await fetch(blob.url)
      if (!res.ok) {
        throw new Error(`download failed ${res.status}`)
      }
      const buffer = Buffer.from(await res.arrayBuffer())
      const contentType = blob.contentType || guessContentType(pathname)

      const uploaded = await put(pathname, buffer, {
        access: "public",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType,
        token: newToken,
      })

      mapping.push({
        pathname,
        oldUrl: blob.url,
        newUrl: uploaded.url,
        size: buffer.length,
        contentType,
      })
      done.add(pathname)
      copied += 1
      console.log(`${label} — copied (${buffer.length} bytes)`)

      if (copied % 25 === 0) {
        fs.writeFileSync(MAPPING_PATH, JSON.stringify(mapping, null, 2))
        fs.writeFileSync(
          PROGRESS_PATH,
          JSON.stringify({ copied, skipped, failed, at: i + 1, total: oldBlobs.length }, null, 2),
        )
      }
    } catch (err) {
      failed += 1
      console.error(`${label} — FAILED: ${err.message}`)
      mapping.push({
        pathname,
        oldUrl: blob.url,
        newUrl: null,
        error: err.message,
      })
    }
  }

  fs.writeFileSync(MAPPING_PATH, JSON.stringify(mapping, null, 2))
  fs.writeFileSync(
    PROGRESS_PATH,
    JSON.stringify(
      {
        copied,
        skipped,
        failed,
        total: oldBlobs.length,
        mappingCount: mapping.length,
        finishedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  )

  const ok = mapping.filter((m) => m.newUrl).length
  console.log("\nDone.")
  console.log(`  copied:  ${copied}`)
  console.log(`  skipped: ${skipped}`)
  console.log(`  failed:  ${failed}`)
  console.log(`  mapped:  ${ok}/${oldBlobs.length}`)
  console.log(`  log:     ${MAPPING_PATH}`)

  if (failed > 0) process.exitCode = 2
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
