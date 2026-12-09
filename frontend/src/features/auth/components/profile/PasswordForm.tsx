import type { FormEvent } from 'react'
import { PasswordInput } from '../../../../shared/components'
import { InfoIcon } from '../../../../shared/components/icons'
import type { PasswordRuleCheck } from '../../utils/passwordValidation'
import { AuthMascot } from '../AuthMascot'
import { useAuthMascot } from '../useAuthMascot'
import { PasswordChecklist } from './PasswordChecklist'

export interface PasswordFormProps {
  formId: string
  currentPassword: string
  newPassword: string
  confirmPassword: string
  rules: PasswordRuleCheck[]
  fieldErrors: Record<string, string | undefined>
  /** Errores de los campos, solo tras intentar enviar (nunca mientras escribe). */
  newPasswordError?: string
  confirmError?: string
  submitError: string | null
  onCurrentChange: (value: string) => void
  onNewChange: (value: string) => void
  onConfirmChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

const FIELD = 'min-h-[52px] rounded-2xl'

/**
 * Cambiar contraseña. El botón "Actualizar contraseña" vive en el pie fijo del panel (form={formId}).
 * Arriba va la mascota de login/registro: saluda, se tapa los ojos en las contraseñas y espía al mostrarlas.
 */
export function PasswordForm({
  formId,
  currentPassword,
  newPassword,
  confirmPassword,
  rules,
  fieldErrors,
  newPasswordError,
  confirmError,
  submitError,
  onCurrentChange,
  onNewChange,
  onConfirmChange,
  onSubmit,
}: PasswordFormProps) {
  const { mascot, areaRef, areaHandlers } = useAuthMascot()
  // Sin campo enfocado y con un error (ej. contraseña actual incorrecta): se pone preocupada.
  const mood = mascot.mood === 'idle' && submitError ? 'worried' : mascot.mood

  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-5" noValidate>
      <div className="-mt-2 flex justify-center">
        <AuthMascot mood={mood} lookX={mascot.lookX} />
      </div>
      <div ref={areaRef} {...areaHandlers} className="space-y-5">
      {submitError && (
        <p role="alert" className="rounded-2xl bg-feedback-error-bg px-4 py-3 text-sm text-feedback-error">
          {submitError}
        </p>
      )}
      <PasswordInput
        label="Contraseña actual"
        name="current_password"
        autoComplete="current-password"
        className={FIELD}
        value={currentPassword}
        onChange={(event) => onCurrentChange(event.target.value)}
        error={fieldErrors.current_password}
      />
      <PasswordInput
        label="Nueva contraseña"
        name="new_password"
        autoComplete="new-password"
        className={FIELD}
        value={newPassword}
        onChange={(event) => onNewChange(event.target.value)}
        error={newPasswordError ?? fieldErrors.new_password ?? fieldErrors.password}
      />
      <PasswordInput
        label="Confirmar nueva contraseña"
        name="confirm_new_password"
        autoComplete="new-password"
        className={FIELD}
        value={confirmPassword}
        onChange={(event) => onConfirmChange(event.target.value)}
        error={confirmError}
      />
      </div>
      <PasswordChecklist rules={rules} />
      <p className="flex items-start gap-2 text-[13px] text-ink-500">
        <InfoIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        Se cerrarán tus sesiones en otros dispositivos.
      </p>
    </form>
  )
}
