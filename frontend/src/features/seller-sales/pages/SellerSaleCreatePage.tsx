import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { ProgressSteps } from '../../../shared/components'
import { BackButton } from '../../../shared/components/BackButton'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { useCreateSellerSale, useSellerSales, type SaleCreateRequest } from '../api'
import { SaleForm } from '../components/SaleForm'
import { SALE_CREATION_STEPS } from '../saleSteps'

/** Datos del formulario en sessionStorage (sin sesiones ni tokens): se borran al crear la venta. */
const NEW_SALE_DRAFT_KEY = 'utrade:new-sale-form'

export function SellerSaleCreatePage() {
  usePageTitle('Nueva venta')
  const navigate = useNavigate()
  const createMutation = useCreateSellerSale()
  // Misma consulta que "Mis ventas" (ya en caché): solo se usa para sugerir lugares usados antes.
  const salesQuery = useSellerSales()

  const locationSuggestions = useMemo(() => {
    const seen = new Set<string>()
    return [...(salesQuery.data ?? [])]
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((sale) => sale.location_text.trim())
      .filter((place) => place && !seen.has(place) && seen.add(place))
      .slice(0, 3)
  }, [salesQuery.data])

  function handleCreate(payload: SaleCreateRequest) {
    createMutation.mutate(payload, {
      onSuccess: (createdSale) => {
        try {
          window.sessionStorage.removeItem(NEW_SALE_DRAFT_KEY)
        } catch {
          // Sin almacenamiento: nada que limpiar.
        }
        navigate(`/seller/sales/${createdSale.id}?created=1`, { replace: true })
      },
    })
  }

  return (
    <div className="space-y-5">
      <BackButton to="/seller/sales" label="Mis ventas" ariaLabel="Volver a mis ventas" />

      <header className="space-y-3">
        <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-ink-900">Nueva venta</h1>
        <ProgressSteps steps={SALE_CREATION_STEPS} currentIndex={0} label="Pasos para crear tu venta" variant="compact" />
        <p className="text-[15px] text-ink-500">Primero los datos; luego agregas productos y publicas.</p>
      </header>

      <SaleForm
        variant="cards"
        submitLabel="Continuar"
        footerNote="Se guarda como borrador. No se publica hasta el final."
        isSubmitting={createMutation.isPending}
        submitError={createMutation.error}
        locationSuggestions={locationSuggestions}
        draftStorageKey={NEW_SALE_DRAFT_KEY}
        onSubmit={handleCreate}
      />
    </div>
  )
}
