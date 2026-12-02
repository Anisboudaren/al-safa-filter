"use client"

import { Package } from 'lucide-react'
import { getLegacyProductImageSrc, getProductImageSrc } from '@/lib/image-utils'
import { cn } from '@/lib/utils'

type ProductImageProps = {
  alsafa?: string | null
  imageUrl?: string | null
  alt?: string
  className?: string
  containerClassName?: string
  fallbackClassName?: string
  showFallbackIcon?: boolean
}

export function ProductImage({
  alsafa,
  imageUrl,
  alt = 'Product image',
  className,
  containerClassName,
  fallbackClassName,
  showFallbackIcon = true,
}: ProductImageProps) {
  const src = getProductImageSrc(alsafa, imageUrl)
  const legacySrc = getLegacyProductImageSrc(alsafa)

  return (
    <div className={cn('relative overflow-hidden bg-white', containerClassName)}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={cn('w-full h-full object-contain', className)}
        onError={(event) => {
          const target = event.target as HTMLImageElement
          // First failure: try the image named after the product code before giving up.
          if (legacySrc && target.dataset.triedLegacy !== '1' && !target.src.endsWith(legacySrc)) {
            target.dataset.triedLegacy = '1'
            target.src = legacySrc
            return
          }
          target.style.display = 'none'
          const fallback = target.nextElementSibling as HTMLElement | null
          if (fallback) fallback.style.display = 'flex'
        }}
      />
      <div
        className={cn(
          'absolute inset-0 hidden items-center justify-center bg-white',
          fallbackClassName,
        )}
      >
        {showFallbackIcon && <Package className="h-8 w-8 text-gray-400" />}
      </div>
    </div>
  )
}
