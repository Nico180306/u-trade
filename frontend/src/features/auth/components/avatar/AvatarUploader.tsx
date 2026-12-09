import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { Avatar } from '../../../../shared/components/Avatar'
import { CameraIcon } from '../../../../shared/components/icons'
import { Toast, type ToastProps } from '../../../../shared/components/Toast'
import { syncAuthenticatedUser } from '../../hooks'
import { AvatarActionSheet } from './AvatarActionSheet'
import { AvatarCropper } from './AvatarCropper'
import { AVATAR_ACCEPT, validateAvatarFile } from './processAvatar'
import { PROFILE_PHOTO_IS_LOCAL_ONLY, removeAvatar, uploadAvatar } from './profilePhotoApi'
import { clearProfilePhotoPreview, showProfilePhoto, useProfilePhoto } from './profilePhotoStore'

export interface AvatarUploaderProps {
  userId: string
  name: string
  avatarUrl?: string | null
}

type ToastState = Omit<ToastProps, 'message'> & { message: string }

/** Avatar de 72 px del perfil: tocarlo abre las opciones para tomar, elegir o quitar la foto. */
export function AvatarUploader({ userId, name, avatarUrl = null }: AvatarUploaderProps) {
  const queryClient = useQueryClient()
  const photo = useProfilePhoto(userId, avatarUrl)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [cropTarget, setCropTarget] = useState<{ file: File; src: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [popKey, setPopKey] = useState(0)
  const [toast, setToast] = useState<ToastState | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), toast.tone === 'error' ? 6000 : 2600)
    return () => window.clearTimeout(timer)
  }, [toast])

  function pickFile(input: HTMLInputElement | null) {
    setSheetOpen(false)
    input?.click()
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Se limpia para poder elegir la misma foto otra vez.
    event.target.value = ''
    if (!file) return
    const problem = validateAvatarFile(file)
    if (problem) {
      setToast({ message: problem, tone: 'error' })
      return
    }
    setCropTarget({ file, src: URL.createObjectURL(file) })
  }

  // Estable mientras el editor está abierto (el editor escucha Escape con esta función).
  const closeCropper = useCallback(() => {
    if (cropTarget) URL.revokeObjectURL(cropTarget.src)
    setCropTarget(null)
  }, [cropTarget])

  async function upload(photoBlob: Blob) {
    if (uploading) return
    const preview = URL.createObjectURL(photoBlob)
    // Optimista: la foto nueva aparece ya en el perfil y en la cabecera.
    showProfilePhoto(userId, preview)
    setUploading(true)
    setToast(null)
    try {
      const updatedUser = await uploadAvatar(photoBlob)
      syncAuthenticatedUser(queryClient, updatedUser)
      clearProfilePhotoPreview(userId)
      setPopKey((key) => key + 1)
      setToast({ message: 'Foto actualizada' })
    } catch (error) {
      clearProfilePhotoPreview(userId)
      setToast({
        message: error instanceof Error ? error.message : 'No pudimos guardar tu foto.',
        tone: 'error',
        action: { label: 'Reintentar', onClick: () => void upload(photoBlob) },
      })
    } finally {
      URL.revokeObjectURL(preview)
      setUploading(false)
    }
  }

  async function handleRemove() {
    if (uploading) return
    setSheetOpen(false)
    showProfilePhoto(userId, null)
    setUploading(true)
    setToast(null)
    try {
      const updatedUser = await removeAvatar()
      syncAuthenticatedUser(queryClient, updatedUser)
      clearProfilePhotoPreview(userId)
      setPopKey((key) => key + 1)
      setToast({ message: 'Foto quitada' })
    } catch (error) {
      clearProfilePhotoPreview(userId)
      setToast({
        message: error instanceof Error ? error.message : 'No pudimos quitar tu foto.',
        tone: 'error',
      })
    } finally {
      setUploading(false)
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Cambiar foto de perfil"
        aria-busy={uploading || undefined}
        disabled={uploading}
        onClick={() => setSheetOpen(true)}
        className="group relative h-[72px] w-[72px] shrink-0 cursor-pointer rounded-full transition duration-150 active:scale-95 disabled:cursor-wait"
      >
        <Avatar key={popKey} src={photo} name={name} size="xl" loading="eager" className={popKey > 0 ? 'avatar-pop' : ''} />

        {uploading && (
          <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center rounded-full bg-ink-900/30">
            <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-white border-t-transparent" />
          </span>
        )}

        {/* Insignia de cámara: el botón entero (72 px) es el área táctil. */}
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -bottom-0.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-brand-700 text-white shadow-xs transition group-hover:bg-brand-900"
        >
          <CameraIcon className="h-3.5 w-3.5" />
        </span>
      </button>

      <input ref={cameraInputRef} type="file" accept={AVATAR_ACCEPT} capture="user" onChange={handleFileChange} className="sr-only" tabIndex={-1} aria-hidden="true" />
      <input ref={galleryInputRef} type="file" accept={AVATAR_ACCEPT} onChange={handleFileChange} className="sr-only" tabIndex={-1} aria-hidden="true" />

      <AvatarActionSheet
        open={sheetOpen}
        hasPhoto={Boolean(photo)}
        busy={uploading}
        localOnly={PROFILE_PHOTO_IS_LOCAL_ONLY}
        onClose={() => setSheetOpen(false)}
        onTakePhoto={() => pickFile(cameraInputRef.current)}
        onPickFromGallery={() => pickFile(galleryInputRef.current)}
        onRemove={() => void handleRemove()}
      />

      {cropTarget &&
        createPortal(
          <AvatarCropper
            file={cropTarget.file}
            src={cropTarget.src}
            returnFocusRef={triggerRef}
            onCancel={closeCropper}
            onConfirm={(photoBlob) => {
              closeCropper()
              void upload(photoBlob)
            }}
          />,
          document.body,
        )}

      {/* Portal: el perfil está dentro de un bloque animado que encerraría el aviso fijo. */}
      {createPortal(<Toast message={toast?.message ?? null} tone={toast?.tone} action={toast?.action} />, document.body)}
    </>
  )
}
