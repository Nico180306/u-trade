/**
 * Errores de tipeo frecuentes en títulos de ventas del campus → forma correcta.
 * Solo sugiere: nunca corrige sin que la persona toque "Corregir".
 */
const COMMON_TYPOS: Record<string, string> = {
  reaglo: 'regalo',
  regaol: 'regalo',
  rgalo: 'regalo',
  regalso: 'regalos',
  reaglos: 'regalos',
  empanda: 'empanada',
  empandas: 'empanadas',
  empanadsa: 'empanadas',
  galeltas: 'galletas',
  galltas: 'galletas',
  gallteas: 'galletas',
  chocolte: 'chocolate',
  chocolatte: 'chocolate',
  choclate: 'chocolate',
  brownis: 'brownies',
  bronies: 'brownies',
  postes: 'postres',
  pstres: 'postres',
  pastle: 'pastel',
  jugso: 'jugos',
  sanduche: 'sánduche',
  sanduches: 'sánduches',
  cafe: 'café',
  limon: 'limón',
  platano: 'plátano',
  mani: 'maní',
  ramso: 'ramos',
  flroes: 'flores',
  floers: 'flores',
  utiles: 'útiles',
  cuadrenos: 'cuadernos',
  acesorios: 'accesorios',
  accesrios: 'accesorios',
}

export interface SpellingSuggestion {
  /** Palabra tal como la escribió la persona. */
  word: string
  /** Palabra sugerida, con la misma mayúscula inicial. */
  suggestion: string
  /** Texto completo ya corregido. */
  correctedText: string
}

function matchCase(original: string, replacement: string): string {
  if (original === original.toUpperCase() && original.length > 1) return replacement.toUpperCase()
  if (original[0] === original[0].toUpperCase()) return replacement[0].toUpperCase() + replacement.slice(1)
  return replacement
}

/** Primera palabra del texto que coincide con un error común, o null. */
export function suggestSpellingFix(text: string): SpellingSuggestion | null {
  const wordPattern = /\p{L}+/gu
  for (const match of text.matchAll(wordPattern)) {
    const word = match[0]
    const fix = COMMON_TYPOS[word.toLowerCase()]
    if (fix && fix !== word.toLowerCase()) {
      const suggestion = matchCase(word, fix)
      const index = match.index ?? 0
      return {
        word,
        suggestion,
        correctedText: text.slice(0, index) + suggestion + text.slice(index + word.length),
      }
    }
  }
  return null
}
