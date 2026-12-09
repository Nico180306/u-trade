import type { FormEvent } from 'react'
import { Input } from '../../../../shared/components'

export interface PersonalDataFormProps {
  formId: string
  fullName: string
  phoneNumber: string
  /** Error del teléfono: solo aparece después de salir del campo o al guardar. */
  phoneError?: string
  fieldErrors: Record<string, string | undefined>
  submitError: string | null
  onFullNameChange: (value: string) => void
  onPhoneChange: (value: string) => void
  onPhoneBlur: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

const FIELD = 'min-h-[52px] rounded-2xl'

/** Nombre y teléfono. El botón "Guardar cambios" vive en el pie fijo del panel (form={formId}). */
export function PersonalDataForm({
  formId,
  fullName,
  phoneNumber,
  phoneError,
  fieldErrors,
  submitError,
  onFullNameChange,
  onPhoneChange,
  onPhoneBlur,
  onSubmit,
}: PersonalDataFormProps) {
  return (
    <form id={formId} onSubmit={onSubmit} className="space-y-5" noValidate>
      {submitError && (
        <p role="alert" className="rounded-2xl bg-feedback-error-bg px-4 py-3 text-sm text-feedback-error">
          {submitError}
        </p>
      )}
      <Input
        label="Nombre completo"
        type="text"
        name="full_name"
        autoComplete="name"
        maxLength={150}
        className={FIELD}
        value={fullName}
        onChange={(event) => onFullNameChange(event.target.value)}
        error={fieldErrors.full_name}
      />
      <Input
        label="Teléfono (opcional)"
        type="tel"
        name="phone_number"
        autoComplete="tel-national"
        inputMode="tel"
        placeholder="0991234567"
        hint="10 dígitos, empieza con 09"
        className={FIELD}
        value={phoneNumber}
        onChange={(event) => onPhoneChange(event.target.value)}
        onBlur={onPhoneBlur}
        error={phoneError ?? fieldErrors.phone_number}
      />
    </form>
  )
}
