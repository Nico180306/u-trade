import { encode } from 'uqr'

export const UTRADE_QR_PREFIX = 'UTRADE:v1:'

export interface QrSvgModel {
  size: number
  pathData: string
}

/** Verifica solo el prefijo del payload para evitar disparos accidentales; la firma HMAC se valida siempre en backend. */
export function isUtradeQrPayload(value: string): boolean {
  return value.trim().startsWith(UTRADE_QR_PREFIX)
}

/** Normaliza el código público manual a formato `UT-XXXXXX` en mayúsculas y sin espacios. */
export function normalizeManualPublicCode(raw: string): string {
  const compact = raw.replace(/\s+/g, '').toUpperCase()
  if (!compact) {
    return ''
  }

  const withoutPrefix = compact.startsWith('UT-')
    ? compact.slice(3)
    : compact.startsWith('UT')
      ? compact.slice(2)
      : compact

  const cleanedBody = withoutPrefix.replace(/^-+/, '')
  if (!cleanedBody) {
    return ''
  }

  return `UT-${cleanedBody}`
}

/** Genera la geometría vectorial del QR (ECC M y quiet-zone de 4 módulos) para renderizado SVG limpio. */
export function buildQrSvgModel(payload: string): QrSvgModel {
  const result = encode(payload, {
    ecc: 'M',
    border: 4,
  })

  const segments: string[] = []
  for (let y = 0; y < result.size; y += 1) {
    const row = result.data[y]
    if (!row) {
      continue
    }

    let x = 0
    while (x < result.size) {
      if (!row[x]) {
        x += 1
        continue
      }

      const startX = x
      while (x < result.size && row[x]) {
        x += 1
      }
      const runLength = x - startX
      segments.push(`M${startX} ${y}h${runLength}v1h-${runLength}z`)
    }
  }

  return {
    size: result.size,
    pathData: segments.join(''),
  }
}
