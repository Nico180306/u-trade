import { useState, type FormEvent } from 'react'
import { BottomSheet, PasswordInput } from '../../../../shared/components'
import { ConsentCheckbox } from '../../../reservations/components/ConsentCheckbox'

export interface DeleteAccountSheetProps {
  open: boolean
  onClose: () => void
  password: string
  onPasswordChange: (value: string) => void
  passwordError?: string
  submitError: string | null
  isPending: boolean
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

const FORM_ID = 'delete-account-form'

/** Confirmación de borrado (anonimización LOPDP). El envío usa el mismo handler de siempre. */
export function DeleteAccountSheet({
  open,
  onClose,
  password,
  onPasswordChange,
  passwordError,
  submitError,
  isPending,
  onSubmit,
}: DeleteAccountSheetProps) {
  const [acknowledged, setAcknowledged] = useState(false)
  const canSubmit = acknowledged && password.length > 0 && !isPending

  function handleClose() {
    setAcknowledged(false)
    onClose()
  }

  return (
    <BottomSheet
      open={open}
      onClose={handleClose}
      dismissible={!isPending}
      title="¿Eliminar tu cuenta?"
      description="Esta acción es permanente."
      footer={
        <div className="flex flex-col gap-1">
          <button
            type="submit"
            form={FORM_ID}
            disabled={!canSubmit}
            aria-busy={isPending || undefined}
            className="flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-feedback-error text-base font-semibold text-white transition duration-150 hover:brightness-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-500 disabled:active:scale-100"
          >
            {isPending && (
              <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {isPending ? 'Eliminando...' : 'Eliminar y anonimizar mi cuenta'}
          </button>
          <button
            type="button"
            onClick={handleClose}
            disabled={isPending}
            className="h-11 w-full cursor-pointer rounded-2xl text-[15px] font-semibold text-ink-700 transition duration-150 hover:bg-canvas active:scale-[0.98] disabled:text-ink-500"
          >
            Cancelar
          </button>
        </div>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} className="space-y-5" noValidate>
        <ul className="space-y-2 rounded-2xl bg-canvas p-4 text-sm leading-snug text-ink-700">
          <li>Se anonimizan tu correo, nombre y teléfono.</li>
          <li>Se cierra tu sesión.</li>
          <li>El acceso a esta cuenta se desactiva de forma permanente.</li>
        </ul>

        {submitError && (
          <p role="alert" className="rounded-2xl bg-feedback-error-bg px-4 py-3 text-sm text-feedback-error">
            {submitError}
          </p>
        )}

        <PasswordInput
          label="Confirma con tu contraseña actual"
          name="delete_current_password"
          autoComplete="current-password"
          className="min-h-[52px] rounded-2xl"
          value={password}
          onChange={(event) => onPasswordChange(event.target.value)}
          error={passwordError}
        />

        <ConsentCheckbox checked={acknowledged} onChange={setAcknowledged}>
          Entiendo que <strong className="font-semibold text-ink-900">no se puede deshacer</strong>.
        </ConsentCheckbox>
      </form>
    </BottomSheet>
  )
}
