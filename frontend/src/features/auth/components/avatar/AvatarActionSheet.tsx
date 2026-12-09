import { useState, type ComponentType, type SVGProps } from 'react'
import { BottomSheet } from '../../../../shared/components'
import { CameraIcon, ImageIcon, TrashIcon } from '../../../../shared/components/icons'

export interface AvatarActionSheetProps {
  open: boolean
  hasPhoto: boolean
  busy: boolean
  /** Mientras no exista el backend, la foto se guarda solo en este dispositivo. */
  localOnly: boolean
  onClose: () => void
  onTakePhoto: () => void
  onPickFromGallery: () => void
  onRemove: () => void
}

function ActionRow({
  icon: Icon,
  label,
  danger = false,
  disabled,
  onClick,
}: {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  label: string
  danger?: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={[
        'flex h-14 w-full cursor-pointer items-center gap-3 rounded-2xl px-3 text-left text-[15px] font-semibold transition duration-150 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60',
        danger ? 'text-feedback-error hover:bg-feedback-error-bg' : 'text-ink-900 hover:bg-canvas',
      ].join(' ')}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${danger ? 'bg-feedback-error-bg' : 'bg-brand-50 text-brand-700'}`}
      >
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      {label}
    </button>
  )
}

/** Opciones de la foto de perfil: tomar, elegir de la galería o quitar (con confirmación ligera). */
export function AvatarActionSheet({
  open,
  hasPhoto,
  busy,
  localOnly,
  onClose,
  onTakePhoto,
  onPickFromGallery,
  onRemove,
}: AvatarActionSheetProps) {
  const [confirmingRemove, setConfirmingRemove] = useState(false)

  function close() {
    setConfirmingRemove(false)
    onClose()
  }

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title="Foto de perfil"
      footer={
        <button
          type="button"
          onClick={close}
          className="h-12 w-full cursor-pointer rounded-2xl text-[15px] font-semibold text-ink-700 hover:bg-canvas"
        >
          Cancelar
        </button>
      }
    >
      {confirmingRemove ? (
        <div role="alertdialog" aria-label="Quitar foto" className="card-enter space-y-3 rounded-2xl bg-feedback-error-bg p-4">
          <p className="text-[15px] font-semibold text-ink-900">¿Quitar tu foto?</p>
          <p className="text-sm text-ink-700">Volverán a mostrarse tus iniciales.</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmingRemove(false)}
              className="h-11 cursor-pointer rounded-2xl bg-surface text-sm font-semibold text-ink-900 hover:bg-canvas"
            >
              No, dejarla
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmingRemove(false)
                onRemove()
              }}
              className="h-11 cursor-pointer rounded-2xl bg-feedback-error text-sm font-semibold text-white hover:opacity-90"
            >
              Quitar
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <ActionRow icon={CameraIcon} label="Tomar foto" disabled={busy} onClick={onTakePhoto} />
          <ActionRow icon={ImageIcon} label="Elegir de la galería" disabled={busy} onClick={onPickFromGallery} />
          {hasPhoto && (
            <ActionRow icon={TrashIcon} label="Quitar foto" danger disabled={busy} onClick={() => setConfirmingRemove(true)} />
          )}
        </div>
      )}
      <p className="mt-3 px-1 text-xs text-ink-500">
        {localOnly
          ? 'Por ahora tu foto se guarda solo en este dispositivo.'
          : 'Tu foto puede verse en tu perfil público.'}
      </p>
    </BottomSheet>
  )
}
