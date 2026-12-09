import { apiRequest } from '../../../../api/client'
import type { components } from '../../../../api/schema'
import { getErrorMessage } from '../../../../shared/utils/errorMessages'
import { updateProfile, type UserMe } from '../../api'

type UploadSignatureResponse = components['schemas']['UploadSignature']

interface CloudinaryUploadApiResponse {
  secure_url?: unknown
  public_id?: unknown
  error?: {
    message?: unknown
  }
}

export const PROFILE_PHOTO_IS_LOCAL_ONLY = false

function extensionForMime(type: string): string {
  if (type === 'image/webp') return 'webp'
  if (type === 'image/png') return 'png'
  return 'jpg'
}

function mapCloudinaryAvatarError(status: number, rawMessage?: string): string {
  const normalized = (rawMessage ?? '').toLowerCase()
  if (normalized.includes('file size too large') || status === 413) {
    return 'La foto recortada supera el límite permitido.'
  }
  if (normalized.includes('invalid image file') || normalized.includes('format')) {
    return 'El archivo no es una imagen válida. Usa formato JPG, PNG o WebP.'
  }
  if (normalized.includes('invalid signature') || status === 401) {
    return 'La autorización de subida expiró. Inténtalo de nuevo.'
  }
  if (status >= 500) {
    return 'El servicio de imágenes no respondió correctamente. Inténtalo de nuevo en unos segundos.'
  }
  return 'No pudimos subir tu foto de perfil. Inténtalo de nuevo.'
}

/**
 * Sube el avatar procesado (512×512 WebP/JPEG) a Cloudinary mediante firma del backend
 * (`purpose: "avatars"`) y persiste `avatar_url` + `avatar_public_id` vía `PATCH /api/v1/auth/me/`.
 */
export async function uploadAvatar(photo: Blob): Promise<UserMe> {
  let signatureData: UploadSignatureResponse
  try {
    signatureData = await apiRequest<UploadSignatureResponse>('/media/upload-signature/', {
      method: 'POST',
      body: { purpose: 'avatars' },
    })
  } catch (error) {
    throw new Error(
      getErrorMessage(error, 'No se pudo obtener autorización para subir tu foto de perfil.'),
      { cause: error },
    )
  }

  const uploadParams = signatureData.upload_params
  if (
    !signatureData.upload_url ||
    !uploadParams?.api_key ||
    !uploadParams.signature ||
    !uploadParams.folder ||
    !Number.isFinite(uploadParams.timestamp)
  ) {
    throw new Error('La respuesta de firma de imagen está incompleta. Inténtalo más tarde.')
  }

  if (
    typeof signatureData.max_file_size_bytes === 'number' &&
    signatureData.max_file_size_bytes > 0 &&
    photo.size > signatureData.max_file_size_bytes
  ) {
    throw new Error('La foto recortada supera el límite permitido por el servidor.')
  }

  const mimeType = photo.type || 'image/webp'
  const file = new File([photo], `avatar.${extensionForMime(mimeType)}`, { type: mimeType })

  const formData = new FormData()
  formData.append('file', file)
  formData.append('api_key', uploadParams.api_key)
  formData.append('timestamp', String(uploadParams.timestamp))
  formData.append('signature', uploadParams.signature)
  formData.append('folder', uploadParams.folder)
  if (uploadParams.allowed_formats) {
    formData.append('allowed_formats', uploadParams.allowed_formats)
  }

  let uploadResponse: Response
  try {
    uploadResponse = await fetch(signatureData.upload_url, {
      method: 'POST',
      credentials: 'omit',
      body: formData,
    })
  } catch {
    throw new Error('No se pudo conectar con Cloudinary. Revisa tu conexión e inténtalo de nuevo.')
  }

  let payload: CloudinaryUploadApiResponse | null = null
  try {
    payload = (await uploadResponse.json()) as CloudinaryUploadApiResponse
  } catch {
    // Respuesta no JSON de Cloudinary; se maneja abajo con payload === null.
  }

  if (!uploadResponse.ok) {
    const rawMessage =
      typeof payload?.error?.message === 'string' ? payload.error.message : undefined
    throw new Error(mapCloudinaryAvatarError(uploadResponse.status, rawMessage))
  }

  const secureUrl = typeof payload?.secure_url === 'string' ? payload.secure_url : ''
  const publicId = typeof payload?.public_id === 'string' ? payload.public_id : ''
  if (!secureUrl || !publicId) {
    throw new Error('Cloudinary respondió sin la URL o identificador de la imagen.')
  }

  try {
    return await updateProfile({
      avatar_url: secureUrl,
      avatar_public_id: publicId,
    })
  } catch (error) {
    throw new Error(getErrorMessage(error, 'No pudimos guardar tu foto de perfil.'), {
      cause: error,
    })
  }
}

/** Elimina la foto de perfil en el backend (y destruye el recurso anterior en Cloudinary). */
export async function removeAvatar(): Promise<UserMe> {
  try {
    return await updateProfile({
      avatar_url: '',
      avatar_public_id: '',
    })
  } catch (error) {
    throw new Error(getErrorMessage(error, 'No pudimos quitar tu foto de perfil.'), {
      cause: error,
    })
  }
}
