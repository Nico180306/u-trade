/**
 * Meta para consultas que se recargan solas (refetchInterval): sus recargas periódicas no
 * encienden la barra de progreso global (TopProgressBar). Un "Reintentar" tras un error sí la enciende.
 */
export const SILENT_REFETCH_META = { silentRefetch: true } as const

export function isSilentRefetch(meta: Record<string, unknown> | undefined): boolean {
  return meta?.silentRefetch === true
}
