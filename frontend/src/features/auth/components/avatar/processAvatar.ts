/** Formatos y límites de la foto de perfil (origen). */
export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp'
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
export const AVATAR_MAX_SOURCE_BYTES = 10 * 1024 * 1024
const OUTPUT_PX = 512
const TARGET_BYTES = 300 * 1024

/** Zona a recortar, en píxeles de la imagen ya orientada. */
export interface CropRect {
  x: number
  y: number
  size: number
}

/** null si el archivo sirve; si no, el mensaje para el aviso. */
export function validateAvatarFile(file: File): string | null {
  if (!ALLOWED_TYPES.has(file.type)) return 'Formato no válido. Usa JPG, PNG o WebP.'
  if (file.size > AVATAR_MAX_SOURCE_BYTES) return 'La imagen es muy pesada (máx. 10 MB).'
  return null
}

async function loadOriented(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  // imageOrientation "from-image" aplica la rotación EXIF: la foto del iPhone no sale girada.
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() }
    } catch {
      // Algunos navegadores no aceptan la opción; se usa <img>, que también respeta EXIF.
    }
  }
  const url = URL.createObjectURL(file)
  let decoded = false
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    decoded = true
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) }
  } finally {
    if (!decoded) {
      URL.revokeObjectURL(url)
    }
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/**
 * Recorta (por defecto, el cuadrado central), lleva a 512×512 y exporta en WebP 0.85
 * (JPEG si el navegador no sabe WebP), bajando la calidad hasta quedar bajo 300 KB.
 * Al volver a codificar desde el canvas se pierden todos los metadatos (EXIF, GPS).
 */
export async function processAvatar(file: File, crop?: CropRect): Promise<Blob> {
  const { source, width, height, release } = await loadOriented(file)
  try {
    const side = Math.min(width, height)
    const area = crop ?? { x: (width - side) / 2, y: (height - side) / 2, size: side }

    const canvas = document.createElement('canvas')
    canvas.width = OUTPUT_PX
    canvas.height = OUTPUT_PX
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Tu navegador no pudo procesar la imagen.')
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    // Fondo blanco por si el PNG trae transparencia (JPEG no la admite).
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, OUTPUT_PX, OUTPUT_PX)
    context.drawImage(source, area.x, area.y, area.size, area.size, 0, 0, OUTPUT_PX, OUTPUT_PX)

    let best: Blob | null = null
    for (const quality of [0.85, 0.75, 0.65, 0.55]) {
      let blob = await toBlob(canvas, 'image/webp', quality)
      if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality)
      if (!blob) break
      best = blob
      if (blob.size <= TARGET_BYTES) break
    }
    if (!best) throw new Error('No pudimos procesar la imagen.')
    return best
  } finally {
    release()
  }
}
