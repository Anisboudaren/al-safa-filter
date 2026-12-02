import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { saveMediaFile } from '@/lib/media-store'
import { saveCatalogueSettings } from '@/lib/site-settings'

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request)
    if (denied) return denied

    const formData = await request.formData()
    const file = formData.get('catalogue') as File | null

    if (!file) {
      return NextResponse.json({ error: 'No catalogue file provided' }, { status: 400 })
    }

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')

    if (!isPdf) {
      return NextResponse.json({ error: 'Catalogue must be a PDF file' }, { status: 400 })
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const buffer = Buffer.from(await file.arrayBuffer())
    const url = await saveMediaFile(`catalogue/${safeName}`, buffer)

    const settings = await saveCatalogueSettings(url, safeName)

    return NextResponse.json({
      success: true,
      url,
      fileName: safeName,
      updatedAt: settings.updatedAt,
      message: 'Catalogue uploaded successfully',
    })
  } catch (error) {
    console.error('Catalogue upload error:', error)
    return NextResponse.json(
      {
        error: 'Failed to upload catalogue',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    )
  }
}
