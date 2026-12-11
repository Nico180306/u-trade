import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { apiRequest } from '../../api/client'
import type { components } from '../../api/schema'
import { getErrorMessage } from '../utils/errorMessages'
import { optimizeUploadImage } from '../utils/optimizeUploadImage'
import { Alert } from './Alert'
import { Badge } from './Badge'
import { Button } from './Button'
import { AlertCircleIcon, CameraIcon, CheckIcon, ImagePlusIcon, TrashIcon } from './icons'

export type CloudinaryUploadPurpose = components['schemas']['UploadPurposeEnum']
export type CloudinaryUploadSignatureResponse = components['schemas']['UploadSignature']

export interface CloudinaryUploadResult {
  imageUrl: string
  imagePublicId: string
}

interface CloudinaryUploadApiResponse {
  secure_url?: unknown
  public_id?: unknown
  error?: {
    message?: unknown
  }
}

export interface CloudinaryImageUploaderProps {
  purpose: CloudinaryUploadPurpose
  currentImageUrl?: string | null
  onUploaded: (result: CloudinaryUploadResult) => void
  onClear?: () => void
  onUploadingChange?: (isUploading: boolean) => void
  disabled?: boolean
  label?: string
  hint?: string
  id?: string
  className?: string
  /**
   * default: miniatura + botones (logos y otros usos).
   * tile: zona 4:3 tocable con "Añadir foto"; con imagen, botones Cambiar y Quitar encima.
   * Solo cambia la presentación: la validación y la subida son las mismas.
   */
  variant?: 'default' | 'tile'
}

const MIME_TO_CLOUDINARY_FORMAT: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
}
const MAX_FILE_SIZE_BYTES = 3 * 1024 * 1024 // 3 MB

type UploadStage = 'idle' | 'optimizing' | 'uploading'

function formatFileSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function mapCloudinaryErrorMessage(status: number, rawMessage?: string): string {
  const normalized = (rawMessage ?? '').toLowerCase()
  if (normalized.includes('file size too large') || status === 413) {
    return 'La imagen excede el tamaño máximo permitido de 3 MB.'
  }
  if (normalized.includes('invalid image file') || normalized.includes('format')) {
    return 'El archivo no es una imagen válida. Usa formato JPG, PNG o WebP.'
  }
  if (normalized.includes('invalid signature') || status === 401) {
    return 'La autorización de subida expiró o no es válida. Intenta seleccionar la imagen nuevamente.'
  }
  if (status >= 500) {
    return 'El servicio de imágenes (Cloudinary) no respondió correctamente. Inténtalo de nuevo en unos segundos.'
  }
  return 'No se pudo subir la imagen a Cloudinary. Verifica el archivo e inténtalo de nuevo.'
}

export function CloudinaryImageUploader({
  purpose,
  currentImageUrl = null,
  onUploaded,
  onClear,
  onUploadingChange,
  disabled = false,
  label,
  hint = 'Formatos permitidos: JPG, PNG o WebP. Se optimiza automáticamente (máx. 3 MB finales).',
  id,
  className = '',
  variant = 'default',
}: CloudinaryImageUploaderProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const messageId = `${inputId}-message`

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const changeButtonRef = useRef<HTMLButtonElement | null>(null)
  const localPreviewUrlRef = useRef<string | null>(null)

  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null)
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null)
  const [uploadStage, setUploadStage] = useState<UploadStage>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const isUploading = uploadStage !== 'idle'
  const busyText = uploadStage === 'optimizing' ? 'Optimizando foto…' : 'Subiendo foto…'
  const defaultBusyText = uploadStage === 'optimizing' ? 'Optimizando imagen…' : 'Subiendo imagen…'

  useEffect(() => {
    return () => {
      if (localPreviewUrlRef.current) {
        URL.revokeObjectURL(localPreviewUrlRef.current)
        localPreviewUrlRef.current = null
      }
    }
  }, [])

  function replaceLocalPreview(nextUrl: string | null) {
    if (localPreviewUrlRef.current) {
      URL.revokeObjectURL(localPreviewUrlRef.current)
    }
    localPreviewUrlRef.current = nextUrl
    setLocalPreviewUrl(nextUrl)
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const rawFile = event.target.files?.[0]
    // Limpiar el input para permitir volver a seleccionar el mismo archivo tras un reintento.
    event.target.value = ''

    if (!rawFile || disabled || isUploading) {
      return
    }

    const hadEmptyTile = variant === 'tile' && !(localPreviewUrl ?? uploadedUrl ?? currentImageUrl)

    setErrorMessage(null)
    setStatusMessage(null)
    setUploadStage('optimizing')
    onUploadingChange?.(true)

    try {
      // 0. Optimizar en cliente (acepta hasta 20 MB de cámara móvil, redimensiona a máx. 1600 px y comprime < 3 MB).
      let file: File
      try {
        const optimized = await optimizeUploadImage(rawFile, {
          maxOutputBytes: MAX_FILE_SIZE_BYTES,
        })
        file = optimized.file
      } catch (error) {
        replaceLocalPreview(null)
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'No pudimos optimizar la imagen seleccionada. Prueba con otra foto.',
        )
        return
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        replaceLocalPreview(null)
        setErrorMessage(
          `La imagen pesa ${formatFileSizeMb(file.size)} y supera el límite de 3 MB.`,
        )
        return
      }

      const previewUrl = URL.createObjectURL(file)
      replaceLocalPreview(previewUrl)
      setUploadStage('uploading')

      // 1. Solicitar parámetros firmados al backend (cookie de sesión + X-CSRFToken vía apiRequest).
      let signatureData: CloudinaryUploadSignatureResponse
      try {
        signatureData = await apiRequest<CloudinaryUploadSignatureResponse>(
          '/media/upload-signature/',
          {
            method: 'POST',
            body: { purpose },
          },
        )
      } catch (error) {
        replaceLocalPreview(null)
        setErrorMessage(
          getErrorMessage(
            error,
            'No se pudo obtener la autorización para subir la imagen. Inténtalo de nuevo.',
          ),
        )
        return
      }

      const uploadParams = signatureData.upload_params
      if (
        !signatureData.upload_url ||
        !uploadParams?.api_key ||
        !uploadParams.signature ||
        !uploadParams.folder ||
        !Number.isFinite(uploadParams.timestamp)
      ) {
        replaceLocalPreview(null)
        setErrorMessage(
          'La respuesta de firma de imagen está incompleta. Inténtalo de nuevo más tarde.',
        )
        return
      }

      if (
        typeof signatureData.max_file_size_bytes === 'number' &&
        signatureData.max_file_size_bytes > 0 &&
        file.size > signatureData.max_file_size_bytes
      ) {
        replaceLocalPreview(null)
        setErrorMessage(
          `La imagen supera el límite autorizado (${formatFileSizeMb(signatureData.max_file_size_bytes)}).`,
        )
        return
      }

      const rawAllowedFormats = uploadParams.allowed_formats
        ? uploadParams.allowed_formats
            .split(',')
            .map((fmt) => fmt.trim().toLowerCase())
            .filter(Boolean)
        : []

      if (rawAllowedFormats.length > 0) {
        const fileFormats = MIME_TO_CLOUDINARY_FORMAT[file.type] ?? []
        const isAllowedByServer = fileFormats.some((fmt) => rawAllowedFormats.includes(fmt))
        if (!isAllowedByServer) {
          replaceLocalPreview(null)
          setErrorMessage('El formato de imagen no está habilitado por el servidor.')
          return
        }
      }

      // 2. Subida directa firmada a Cloudinary SIN credentials ni X-CSRFToken,
      // copiando file + cada clave exacta de upload_params (incluyendo allowed_formats).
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
        replaceLocalPreview(null)
        setErrorMessage(
          'No se pudo conectar con Cloudinary para subir la imagen. Revisa tu conexión e inténtalo de nuevo.',
        )
        return
      }

      let payload: CloudinaryUploadApiResponse | null = null
      try {
        payload = (await uploadResponse.json()) as CloudinaryUploadApiResponse
      } catch {
        payload = null
      }

      if (!uploadResponse.ok) {
        replaceLocalPreview(null)
        const rawCloudinaryError =
          typeof payload?.error?.message === 'string' ? payload.error.message : undefined
        setErrorMessage(mapCloudinaryErrorMessage(uploadResponse.status, rawCloudinaryError))
        return
      }

      const secureUrl = typeof payload?.secure_url === 'string' ? payload.secure_url : ''
      const publicId = typeof payload?.public_id === 'string' ? payload.public_id : ''

      if (!secureUrl || !publicId) {
        replaceLocalPreview(null)
        setErrorMessage(
          'Cloudinary respondió sin la URL o identificador de la imagen. Inténtalo nuevamente.',
        )
        return
      }

      setUploadedUrl(secureUrl)
      setStatusMessage('Imagen subida correctamente.')
      onUploaded({ imageUrl: secureUrl, imagePublicId: publicId })
      if (hadEmptyTile && document.activeElement === document.body) {
        window.requestAnimationFrame(() => changeButtonRef.current?.focus())
      }
    } finally {
      setUploadStage('idle')
      onUploadingChange?.(false)
    }
  }

  const isLogo = purpose === 'logos'
  const effectiveLabel =
    label ?? (isLogo ? 'Logo del emprendimiento' : 'Foto del producto')
  const previewSrc = localPreviewUrl ?? uploadedUrl ?? currentImageUrl ?? null

  function clearImage() {
    replaceLocalPreview(null)
    setUploadedUrl(null)
    setErrorMessage(null)
    setStatusMessage(null)
    onClear?.()
  }

  if (variant === 'tile') {
    const pickDisabled = disabled || isUploading
    const circleButton =
      'flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-surface/95 text-ink-900 shadow-soft backdrop-blur-sm transition duration-150 hover:bg-surface active:scale-95 disabled:cursor-not-allowed disabled:opacity-60'

    return (
      <div
        aria-busy={isUploading || undefined}
        className={['flex flex-col gap-1.5', className].filter(Boolean).join(' ')}
      >
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={pickDisabled}
          aria-describedby={messageId}
          aria-invalid={errorMessage ? true : undefined}
          aria-label={label ?? 'Foto del producto (opcional)'}
          onChange={(event) => void handleFileChange(event)}
          className="sr-only"
        />

        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-brand-50/60">
          {previewSrc ? (
            <>
              <img src={previewSrc} alt={effectiveLabel} className="h-full w-full object-cover" />
              {!isUploading && (
                <div className="absolute right-3 bottom-3 flex gap-2">
                  <button
                    ref={changeButtonRef}
                    type="button"
                    aria-label="Cambiar foto"
                    disabled={pickDisabled}
                    onClick={() => fileInputRef.current?.click()}
                    className={circleButton}
                  >
                    <CameraIcon aria-hidden="true" className="h-5 w-5" />
                  </button>
                  {onClear && (
                    <button
                      type="button"
                      aria-label="Quitar foto"
                      disabled={pickDisabled}
                      onClick={clearImage}
                      className={`${circleButton} text-feedback-error`}
                    >
                      <TrashIcon aria-hidden="true" className="h-5 w-5" />
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              disabled={pickDisabled}
              onClick={() => fileInputRef.current?.click()}
              className={[
                'flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 text-brand-700 transition duration-150 hover:bg-brand-50 active:scale-[0.99] disabled:cursor-not-allowed',
                errorMessage ? 'ring-2 ring-feedback-error ring-inset' : 'ring-1 ring-line-strong ring-inset',
                'rounded-2xl',
              ].join(' ')}
            >
              <ImagePlusIcon aria-hidden="true" className="h-8 w-8" />
              <span className="text-sm font-semibold">Añadir foto (opcional)</span>
            </button>
          )}

          {isUploading && (
            <div
              role="status"
              aria-live="polite"
              className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink-900/50 text-sm font-semibold text-white"
            >
              <span aria-hidden="true" className="h-7 w-7 animate-spin rounded-full border-2 border-white border-t-transparent" />
              {busyText}
            </div>
          )}
        </div>

        <p
          id={messageId}
          role={errorMessage ? 'alert' : undefined}
          aria-live={errorMessage ? 'assertive' : 'polite'}
          className="text-[13px]"
        >
          {errorMessage ? (
            <span className="flex items-start gap-1.5 font-medium text-feedback-error">
              <AlertCircleIcon aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {errorMessage}
            </span>
          ) : (
            <span className="text-ink-500">{hint}</span>
          )}
        </p>
      </div>
    )
  }

  return (
    <div
      aria-busy={isUploading || undefined}
      className={['flex flex-col gap-2', className].filter(Boolean).join(' ')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-medium text-ink-900">
          {effectiveLabel}
        </label>
        {isUploading && (
          <span role="status" aria-live="polite">
            <Badge variant="info">{defaultBusyText}</Badge>
          </span>
        )}
        {!isUploading && statusMessage && <Badge variant="success">Lista</Badge>}
      </div>

      <div className="rounded-2xl border border-line bg-canvas p-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div
            className={[
              'relative flex shrink-0 items-center justify-center overflow-hidden border border-line bg-surface text-xs font-medium text-ink-500',
              isLogo ? 'h-20 w-20 rounded-2xl' : 'h-28 w-full rounded-xl sm:w-28',
            ].join(' ')}
          >
            {previewSrc ? (
              <img
                src={previewSrc}
                alt={effectiveLabel}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="px-2 text-center">Sin imagen</span>
            )}

            {isUploading && (
              <div
                aria-hidden="true"
                className="absolute inset-0 flex items-center justify-center bg-ink-900/50"
              >
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent" />
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <input
              ref={fileInputRef}
              id={inputId}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={disabled || isUploading}
              aria-describedby={messageId}
              aria-invalid={errorMessage ? true : undefined}
              onChange={(event) => void handleFileChange(event)}
              className="sr-only"
            />

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                size="md"
                fullWidth
                loading={isUploading}
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
              >
                {isUploading
                  ? defaultBusyText
                  : previewSrc
                    ? 'Cambiar imagen'
                    : 'Seleccionar imagen'}
              </Button>

              {onClear && previewSrc && !isUploading && (
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  disabled={disabled}
                  onClick={clearImage}
                >
                  Quitar
                </Button>
              )}
            </div>

            <p id={messageId} className="text-xs text-ink-500">
              {hint}
            </p>
          </div>
        </div>
      </div>

      {errorMessage && (
        <Alert variant="error" className="text-xs">
          {errorMessage}
        </Alert>
      )}

      {!errorMessage && statusMessage && (
        <p role="status" className="flex items-center gap-1 text-xs font-medium text-feedback-success">
          <CheckIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          {statusMessage}
        </p>
      )}
    </div>
  )
}
