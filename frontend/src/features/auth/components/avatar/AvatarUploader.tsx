import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { Avatar } from '../../../../shared/components/Avatar'
import { CameraIcon } from '../../../../shared/components/icons'
import { notify } from '../../../../shared/lib/notify'
import { syncAuthenticatedUser } from '../../hooks'
import { AvatarActionSheet } from './AvatarActionSheet'
import { AvatarCropper } from './AvatarCropper'
import { AVATAR_ACCEPT, validateAvatarFile } from './processAvatar'
import { PROFILE_PHOTO_IS_LOCAL_ONLY, removeAvatar, uploadAvatar } from './profilePhotoApi'
import { clearProfilePhotoPreview, showProfilePhoto, useProfilePhoto } from './profilePhotoStore'
import { Spinner } from '../../../../shared/components/Spinner'

export interface AvatarUploaderProps {
  userId: string
  name: string
  avatarUrl?: string | null
}

/** Avatar de 88 px del perfil: tocarlo abre las opciones para tomar, elegir o quitar la foto. */
export function AvatarUploader({ userId, name, avatarUrl = null }: AvatarUploaderProps) {
  const queryClient = useQueryClient()
  const photo = useProfilePhoto(userId, avatarUrl)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [cropTarget, setCropTarget] = useState<{ file: File; src: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [popKey, setPopKey] = useState(0)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)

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
      notify.error(problem)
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
    notify.dismiss()
    try {
      const updatedUser = await uploadAvatar(photoBlob)
      syncAuthenticatedUser(queryClient, updatedUser)
      clearProfilePhotoPreview(userId)
      setPopKey((key) => key + 1)
      notify.success('Foto actualizada')
    } catch (error) {
      clearProfilePhotoPreview(userId)
      notify.error(error instanceof Error ? error.message : 'No pudimos guardar tu foto.', {
        retry: () => void upload(photoBlob),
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
    notify.dismiss()
    try {
      const updatedUser = await removeAvatar()
      syncAuthenticatedUser(queryClient, updatedUser)
      clearProfilePhotoPreview(userId)
      setPopKey((key) => key + 1)
      notify.success('Foto quitada')
    } catch (error) {
      clearProfilePhotoPreview(userId)
      notify.error(error instanceof Error ? error.message : 'No pudimos quitar tu foto.')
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
        className="group relative h-[88px] w-[88px] shrink-0 cursor-pointer rounded-full ring-4 ring-white transition duration-150 focus-visible:outline-white active:scale-95 disabled:cursor-wait"
      >
        <Avatar key={popKey} src={photo} name={name} size="2xl" loading="eager" className={popKey > 0 ? 'avatar-pop' : ''} />

        {uploading && (
          <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center rounded-full bg-scrim/40">
            <Spinner size="lg" label={null} className="text-white" />
          </span>
        )}

        {/* Insignia de cámara: el botón entero (88 px) es el área táctil. */}
        <span
          aria-hidden="true"
          className="absolute -right-1 -bottom-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-brand-solid bg-surface text-brand-700 shadow-xs transition group-hover:bg-brand-50"
        >
          <CameraIcon className="h-4 w-4" />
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
    </>
  )
}
