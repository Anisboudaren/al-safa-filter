import sharp from 'sharp'
import { saveMediaFile } from '@/lib/media-store'

export const PRODUCT_IMAGE_MAX_SIZE = 1200
export const PRODUCT_IMAGE_QUALITY = 88

/**
 * Convert an uploaded product image (AVIF, falling back to WebP, then the original)
 * and save it on the server. Returns its public URL (/media/products/...).
 */
export async function uploadProcessedProductImage(
  imageBuffer: Buffer,
  baseFileName: string,
  originalContentType: string,
  originalExtension?: string,
): Promise<string> {
  const resized = () =>
    sharp(imageBuffer).rotate().resize(PRODUCT_IMAGE_MAX_SIZE, PRODUCT_IMAGE_MAX_SIZE, {
      fit: 'inside',
      withoutEnlargement: true,
    })

  try {
    const avifBuffer = await resized().avif({ quality: PRODUCT_IMAGE_QUALITY }).toBuffer()
    return await saveMediaFile(`${baseFileName}.avif`, avifBuffer)
  } catch {
    try {
      const webpBuffer = await resized().webp({ quality: PRODUCT_IMAGE_QUALITY }).toBuffer()
      return await saveMediaFile(`${baseFileName}.webp`, webpBuffer)
    } catch {
      const extension = (originalExtension || originalContentType.split('/')[1] || 'jpg').toLowerCase()
      return await saveMediaFile(`${baseFileName}.${extension}`, imageBuffer)
    }
  }
}
