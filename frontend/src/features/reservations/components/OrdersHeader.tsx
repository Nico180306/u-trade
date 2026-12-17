import { PageHero } from '../../../shared/components/PageHero'

export interface OrdersHeaderProps {
  title: string
  subtitle?: string
}

/** Cabecera de marca compacta de "Mis pedidos". */
export function OrdersHeader({ title, subtitle }: OrdersHeaderProps) {
  return <PageHero title={title} subtitle={subtitle} />
}
