import type { PublicSaleSummary } from './api'

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_FEATURED = 5

/**
 * Elige hasta 5 destacadas solo con datos reales, en este orden:
 * 1) en curso que cierran en < 24 h (las que cierran antes primero),
 * 2) el resto en curso con stock, de menos a más unidades,
 * 3) próximas, de la que empieza antes a la que empieza después.
 * (Reservas por venta y fecha de creación no vienen en el listado público: esos criterios se saltan.)
 */
export function pickFeaturedSales(sales: PublicSaleSummary[], serverNowMs: number): PublicSaleSummary[] {
  const active = sales.filter((sale) => sale.phase === 'ACTIVE' && sale.total_available_stock > 0)
  const endsIn = (sale: PublicSaleSummary) => Date.parse(sale.ends_at) - serverNowMs

  const closingSoon = active.filter((sale) => endsIn(sale) > 0 && endsIn(sale) < DAY_MS).sort((a, b) => endsIn(a) - endsIn(b))
  const restActive = active
    .filter((sale) => !closingSoon.includes(sale))
    .sort((a, b) => a.total_available_stock - b.total_available_stock)
  const upcoming = sales
    .filter((sale) => sale.phase === 'UPCOMING')
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))

  return [...closingSoon, ...restActive, ...upcoming].slice(0, MAX_FEATURED)
}
