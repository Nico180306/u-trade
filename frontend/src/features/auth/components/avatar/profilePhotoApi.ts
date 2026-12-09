import { profilePhotoStorageKey, showProfilePhoto } from './profilePhotoStore'

/**
 * Capa de servicio de la foto de perfil.
 *
 * TODO(backend): hoy NO existe en la API ni el campo ni el endpoint. Mientras tanto la foto
 * (ya recortada a 512×512 y sin metadatos) se guarda solo en este dispositivo.
 * Para que sea real y la vean otros, el backend necesita:
 *   1. Modelo User: `avatar_url` (URLField, vacío por defecto) y `avatar_public_id` (CharField).
 *   2. UploadPurpose nuevo "avatars" en POST /api/v1/media/upload-signature/ (el mismo flujo
 *      firmado de Cloudinary que ya usan "sales" y "logos"): carpeta propia, allowed_formats
 *      jpg,png,webp, límite ~1 MB. Cloudinary asigna un public_id aleatorio (nunca el nombre del archivo)
 *      y valida que sea una imagen real.
 *   3. PATCH /api/v1/auth/me/ aceptando `avatar_url` + `avatar_public_id` (o vacío para quitarla),
 *      validando en services.py que la URL sea de nuestra cuenta y carpeta de Cloudinary, y
 *      borrando la imagen anterior con transaction.on_commit().
 *   4. UserMe (y la ficha pública del vendedor, si se decide mostrarla) con `avatar_url`;
 *      después, regenerar openapi.yaml y schema.d.ts.
 * Cuando exista: subir con el mismo flujo que CloudinaryImageUploader (purpose "avatars"),
 * hacer el PATCH y devolver la URL con withVersion().
 */
export const PROFILE_PHOTO_IS_LOCAL_ONLY = true

/** Añade ?v= para que el navegador no muestre la foto vieja si la URL no cambia. */
export function withVersion(url: string): string {
  if (url.startsWith('data:') || url.startsWith('blob:')) return url
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}v=${Date.now()}`
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('No pudimos leer la imagen.'))
    reader.readAsDataURL(blob)
  })
}

/** Guarda la foto y la muestra en toda la app. Devuelve la URL final. */
export async function uploadAvatar(userId: string, photo: Blob): Promise<string> {
  const url = await blobToDataUrl(photo)
  try {
    window.localStorage.setItem(profilePhotoStorageKey(userId), url)
  } catch {
    throw new Error('No hay espacio para guardar la foto en este dispositivo.')
  }
  showProfilePhoto(userId, url)
  return url
}

/** Quita la foto: vuelven las iniciales. */
export async function removeAvatar(userId: string): Promise<void> {
  try {
    window.localStorage.removeItem(profilePhotoStorageKey(userId))
  } catch {
    // Sin almacenamiento: no había nada guardado.
  }
  showProfilePhoto(userId, null)
}
