import { Link, useNavigate } from 'react-router-dom'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { useCreateSellerSale, type SaleCreateRequest } from '../api'
import { SaleForm } from '../components/SaleForm'

export function SellerSaleCreatePage() {
  usePageTitle('Nueva venta')
  const navigate = useNavigate()
  const createMutation = useCreateSellerSale()

  function handleCreate(payload: SaleCreateRequest) {
    createMutation.mutate(payload, {
      onSuccess: (createdSale) => {
        navigate(`/seller/sales/${createdSale.id}?created=1`, { replace: true })
      },
    })
  }

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/seller/sales"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:text-brand-900"
        >
          ← Volver a mis ventas
        </Link>
      </div>

      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-500">Paso 1 de 2</p>
        <h1 className="mt-1 text-xl font-extrabold tracking-tight text-ink-900">
          Nueva venta programada
        </h1>
        <p className="mt-1 text-sm text-ink-700">
          La venta se guardará primero como borrador. En el siguiente paso agregarás tus productos
          con foto y podrás publicarla.
        </p>

        <div className="mt-5">
          <SaleForm
            submitLabel="Crear borrador y agregar productos"
            isSubmitting={createMutation.isPending}
            submitError={createMutation.error}
            onSubmit={handleCreate}
          />
        </div>
      </section>
    </div>
  )
}
