/**
 * Optimización automática en cliente para fotos de cámara/galería antes de subir a Cloudinary.
 * Sin dependencias externas: redimensiona vía <canvas>, respeta orientación EXIF y comprime a
 * WebP (o JPEG si el navegador/backend no admite WebP).
 */

export const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024 // 20 MB crudos
export const MAX_IMAGE_DIMENSION_PX = 1600
export const SKIP_RECOMPRESS_MAX_BYTES = 500 * 1024 // 500 KB
export const RETRY_COMPRESSION_THRESHOLD_BYTES = Math.round(2.8 * 1024 * 1024) // 2.8 MB
export const DEFAULT_MAX_OUTPUT_BYTES = 3 * 1024 * 1024 // 3 MB (límite real del backend)

const INITIAL_QUALITY = 0.82
const RETRY_QUALITY = 0.7

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const EXTENSION_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}
const MIME_TO_FORMATS: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
}

export interface OptimizeUploadImageOptions {
  maxRawBytes?: number
  maxOutputBytes?: number
  maxDimensionPx?: number
  /** Formatos aceptados por el backend (ej. ['jpg', 'png', 'webp']). */
  allowedFormats?: string[]
}

export interface OptimizedUploadImageResult {
  file: File
  wasCompressed: boolean
  originalBytes: number
  optimizedBytes: number
  width: number
  height: number
}

interface DecodedImage {
  source: CanvasImageSource
  width: number
  height: number
  release: () => void
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function resolveMimeType(file: File): string {
  if (file.type) {
    return file.type.toLowerCase()
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return EXTENSION_TO_MIME[ext] ?? ''
}

function isFormatAllowed(mimeType: string, allowedFormats: string[]): boolean {
  const candidates = MIME_TO_FORMATS[mimeType] ?? []
  return candidates.some((fmt) => allowedFormats.includes(fmt))
}

function replaceExtension(filename: string, nextExt: string): string {
  const base = filename.replace(/\.[^/.]+$/, '') || 'imagen'
  return `${base}.${nextExt}`
}

async function decodeOrientedImage(file: File): Promise<DecodedImage> {
  // createImageBitmap con imageOrientation: 'from-image' respeta rotación EXIF en móvil.
  if (typeof window !== 'undefined' && 'createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          release: () => bitmap.close(),
        }
      }
      bitmap.close()
    } catch {
      // Caer al decodificador <img>, que también aplica orientación EXIF en navegadores modernos.
    }
  }

  const objectUrl = URL.createObjectURL(file)
  let released = false
  const revoke = () => {
    if (!released) {
      released = true
      URL.revokeObjectURL(objectUrl)
    }
  }

  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = objectUrl
    await img.decode()
    if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
      throw new Error('Dimensiones inválidas')
    }
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      release: revoke,
    }
  } catch {
    revoke()
    throw new Error(
      'No pudimos abrir esta imagen. El archivo parece estar dañado o no es una imagen válida (JPG, PNG o WebP).',
    )
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, mimeType, quality))
}

function drawOnCanvas(
  source: CanvasImageSource,
  targetWidth: number,
  targetHeight: number,
  fillWhiteBackground: boolean,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight
  const context = canvas.getContext('2d')
  if (!context) {
    canvas.width = 0
    canvas.height = 0
    throw new Error('Tu navegador no pudo procesar la imagen.')
  }
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  if (fillWhiteBackground) {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, targetWidth, targetHeight)
  }
  context.drawImage(source, 0, 0, targetWidth, targetHeight)
  return canvas
}

async function encodeCanvas(
  source: CanvasImageSource,
  targetWidth: number,
  targetHeight: number,
  preferWebp: boolean,
): Promise<Blob> {
  if (preferWebp) {
    const webpCanvas = drawOnCanvas(source, targetWidth, targetHeight, false)
    try {
      const firstPass = await canvasToBlob(webpCanvas, 'image/webp', INITIAL_QUALITY)
      if (firstPass && firstPass.type === 'image/webp') {
        if (firstPass.size <= RETRY_COMPRESSION_THRESHOLD_BYTES) {
          return firstPass
        }
        const secondPass = await canvasToBlob(webpCanvas, 'image/webp', RETRY_QUALITY)
        if (secondPass && secondPass.type === 'image/webp') {
          return secondPass.size < firstPass.size ? secondPass : firstPass
        }
        return firstPass
      }
    } finally {
      webpCanvas.width = 0
      webpCanvas.height = 0
    }
  }

  // Fallback a JPEG con fondo blanco por si el archivo original tenía transparencia.
  const jpegCanvas = drawOnCanvas(source, targetWidth, targetHeight, true)
  try {
    const firstPass = await canvasToBlob(jpegCanvas, 'image/jpeg', INITIAL_QUALITY)
    if (!firstPass) {
      throw new Error('No pudimos comprimir la imagen seleccionada.')
    }
    if (firstPass.size <= RETRY_COMPRESSION_THRESHOLD_BYTES) {
      return firstPass
    }
    const secondPass = await canvasToBlob(jpegCanvas, 'image/jpeg', RETRY_QUALITY)
    if (secondPass && secondPass.size < firstPass.size) {
      return secondPass
    }
    return firstPass
  } finally {
    jpegCanvas.width = 0
    jpegCanvas.height = 0
  }
}

/**
 * Valida, redimensiona (máx. 1600 px) y comprime una imagen cruda de cámara/galería (hasta 20 MB)
 * para cumplir el límite de 3 MB del backend sin dependencias externas.
 */
export async function optimizeUploadImage(
  file: File,
  options: OptimizeUploadImageOptions = {},
): Promise<OptimizedUploadImageResult> {
  const maxRawBytes = options.maxRawBytes ?? MAX_RAW_IMAGE_BYTES
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES
  const maxDimensionPx = options.maxDimensionPx ?? MAX_IMAGE_DIMENSION_PX
  const allowedFormats = (options.allowedFormats ?? ['jpg', 'png', 'webp']).map((fmt) =>
    fmt.trim().toLowerCase(),
  )

  if (file.size <= 0) {
    throw new Error('El archivo seleccionado está vacío.')
  }

  const mimeType = resolveMimeType(file)
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error('Formato no permitido. Selecciona una imagen JPG, PNG o WebP.')
  }

  if (file.size > maxRawBytes) {
    throw new Error(
      `La imagen pesa ${formatMb(file.size)} y supera el máximo permitido de ${formatMb(maxRawBytes)} antes de optimizar.`,
    )
  }

  const decoded = await decodeOrientedImage(file)
  try {
    const { source, width, height } = decoded
    const longestSide = Math.max(width, height)

    // Evitar recompresión innecesaria si ya es liviana, cabe en 1600 px y usa formato permitido.
    if (
      file.size < SKIP_RECOMPRESS_MAX_BYTES &&
      longestSide <= maxDimensionPx &&
      isFormatAllowed(mimeType, allowedFormats)
    ) {
      return {
        file,
        wasCompressed: false,
        originalBytes: file.size,
        optimizedBytes: file.size,
        width,
        height,
      }
    }

    const scale = longestSide > maxDimensionPx ? maxDimensionPx / longestSide : 1
    const targetWidth = Math.max(1, Math.round(width * scale))
    const targetHeight = Math.max(1, Math.round(height * scale))
    const preferWebp = allowedFormats.includes('webp')

    const blob = await encodeCanvas(source, targetWidth, targetHeight, preferWebp)
    const outputMime = blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg'
    const outputExt = outputMime === 'image/webp' ? 'webp' : 'jpg'
    const optimizedFile = new File([blob], replaceExtension(file.name, outputExt), {
      type: outputMime,
      lastModified: Date.now(),
    })

    if (optimizedFile.size > maxOutputBytes) {
      throw new Error(
        `Incluso optimizada, la imagen pesa ${formatMb(optimizedFile.size)} y supera el límite de ${formatMb(maxOutputBytes)}. Prueba con otra foto.`,
      )
    }

    return {
      file: optimizedFile,
      wasCompressed: true,
      originalBytes: file.size,
      optimizedBytes: optimizedFile.size,
      width: targetWidth,
      height: targetHeight,
    }
  } finally {
    decoded.release()
  }
}
