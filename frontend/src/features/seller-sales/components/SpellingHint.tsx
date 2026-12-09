import { suggestSpellingFix } from '../../../shared/utils/spelling'

export interface SpellingHintProps {
  text: string
  onApply: (correctedText: string) => void
}

/** Sugerencia suave bajo un campo de texto. No bloquea el envío ni corrige sola. */
export function SpellingHint({ text, onApply }: SpellingHintProps) {
  const fix = suggestSpellingFix(text)
  if (!fix) return null

  return (
    <p role="status" className="-mt-2 flex flex-wrap items-center gap-x-2 text-sm text-ink-700">
      <span>
        ¿Quisiste decir <span className="font-semibold text-ink-900">“{fix.suggestion}”</span>?
      </span>
      <button
        type="button"
        onClick={() => onApply(fix.correctedText)}
        className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-1 font-semibold text-brand-700 underline underline-offset-4 hover:bg-brand-50"
      >
        Corregir
      </button>
    </p>
  )
}
