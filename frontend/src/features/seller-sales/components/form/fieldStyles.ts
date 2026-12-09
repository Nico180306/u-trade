/** Estilos compartidos de los campos de los formularios de venta y producto (52 px, rounded-2xl, 16 px). */
export const LABEL = 'text-sm font-semibold text-ink-900'
export const CONTROL =
  'w-full rounded-2xl border bg-surface text-base text-ink-900 placeholder:text-ink-500 transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-ink-500'
export const CONTROL_STATE = (error?: string) =>
  error
    ? 'border-feedback-error focus:border-feedback-error focus:ring-feedback-error'
    : 'border-line-strong focus:border-brand-500 focus:ring-brand-500'
