const DRAFT_KEY = 'utrade:register-draft'

export interface RegisterDraft {
  fullName: string
  email: string
  phoneNumber: string
}

const EMPTY_DRAFT: RegisterDraft = { fullName: '', email: '', phoneNumber: '' }

// Borrador del registro para que no se pierda si el celular recarga la pestaña al cambiar de app.
// Solo campos no sensibles y en sessionStorage (se borra al cerrar la pestaña): la contraseña y los
// consentimientos nunca se guardan, y la sesión sigue siendo exclusivamente la cookie del backend.
export function readRegisterDraft(): RegisterDraft {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY)
    if (!raw) return EMPTY_DRAFT
    const parsed = JSON.parse(raw) as Partial<RegisterDraft>
    return {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      phoneNumber: typeof parsed.phoneNumber === 'string' ? parsed.phoneNumber : '',
    }
  } catch {
    return EMPTY_DRAFT
  }
}

export function saveRegisterDraft(draft: RegisterDraft): void {
  try {
    if (!draft.fullName && !draft.email && !draft.phoneNumber) {
      window.sessionStorage.removeItem(DRAFT_KEY)
      return
    }
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Sin almacenamiento disponible (navegación privada estricta) el formulario funciona igual, solo sin borrador.
    return
  }
}

export function clearRegisterDraft(): void {
  saveRegisterDraft(EMPTY_DRAFT)
}
