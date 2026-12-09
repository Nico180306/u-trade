import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Alert, Button, Countdown, Modal, Skeleton } from '../../../shared/components'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatEcuadorSaleSchedule } from '../../../shared/utils/format'
import { useHealth } from '../../auth/hooks'
import { RESERVATIONS_QUERY_KEYS } from '../../reservations/api'
import { SellerSaleReservationsPanel } from '../../reservations/components/SellerSaleReservationsPanel'
import {
  useAdjustSaleItemStock,
  useCancelSellerSale,
  useCreateSaleItem,
  useDeleteSaleItem,
  useDuplicateSellerSale,
  usePublishSellerSale,
  useSellerSale,
  useUpdateSaleItem,
  useUpdateSellerSale,
  type PatchedSaleItemUpdateRequest,
  type SaleCreateRequest,
  type SaleItem,
  type SaleItemCreateRequest,
} from '../api'
import { SaleForm } from '../components/SaleForm'
import { SaleItemCard } from '../components/SaleItemCard'
import { SaleItemFormModal } from '../components/SaleItemFormModal'
import { SaleStatusBadge } from '../components/SaleStatusBadge'
import {
  formatPaymentMethods,
  getCountdownTargetForSale,
  getSalePhaseBadgeMeta,
  isSaleCancellable,
  isSaleEditable,
  isSaleStockAdjustable,
} from '../constants'

export function SellerSaleDetailPage() {
  const { id: saleId } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()

  const justCreated = searchParams.get('created') === '1'
  const justDuplicated = searchParams.get('duplicated') === '1'

  const saleQuery = useSellerSale(saleId)
  const healthQuery = useHealth()

  const updateSaleMutation = useUpdateSellerSale(saleId ?? '')
  const publishMutation = usePublishSellerSale()
  const cancelMutation = useCancelSellerSale()
  const duplicateMutation = useDuplicateSellerSale()
  const createItemMutation = useCreateSaleItem(saleId ?? '')
  const updateItemMutation = useUpdateSaleItem(saleId ?? '')
  const deleteItemMutation = useDeleteSaleItem(saleId ?? '')
  const adjustStockMutation = useAdjustSaleItemStock(saleId ?? '')

  const [itemModalOpen, setItemModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<SaleItem | null>(null)
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [saleSavedMessage, setSaleSavedMessage] = useState<string | null>(null)
  const [adjustingTarget, setAdjustingTarget] = useState<{ itemId: string; delta: number } | null>(
    null,
  )
  const [adjustErrorItemId, setAdjustErrorItemId] = useState<string | null>(null)
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null)
  const [deleteErrorItemId, setDeleteErrorItemId] = useState<string | null>(null)

  const sortedItems = useMemo(() => {
    const items = saleQuery.data?.items ?? []
    return [...items].sort((a, b) => a.display_order - b.display_order)
  }, [saleQuery.data?.items])

  usePageTitle(
    saleQuery.data ? `${saleQuery.data.title} · Gestionar venta` : 'Gestionar venta',
  )

  if (!saleId) {
    return (
      <Alert variant="error" title="Venta no especificada">
        No pudimos identificar la venta solicitada.
      </Alert>
    )
  }

  if (saleQuery.isPending) {
    return (
      <div className="space-y-4" role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">Cargando gestión de venta…</span>
        <Skeleton className="h-10 w-40 rounded-xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    )
  }

  if (saleQuery.isError) {
    return (
      <div className="space-y-4">
        <Link
          to="/seller/sales"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:text-brand-900"
        >
          ← Volver a mis ventas
        </Link>
        <Alert variant="error" title="No pudimos cargar esta venta">
          <p>{getErrorMessage(saleQuery.error)}</p>
        </Alert>
      </div>
    )
  }

  const sale = saleQuery.data
  const phaseMeta = getSalePhaseBadgeMeta(sale)
  const editable = isSaleEditable(sale)
  const stockAdjustable = isSaleStockAdjustable(sale)
  const cancellable = isSaleCancellable(sale)
  const activeItemsCount = sortedItems.filter((item) => item.is_active).length
  const countdownMeta = getCountdownTargetForSale(sale)
  const serverTimeIso = healthQuery.data?.server_time ?? null

  function clearUrlHints() {
    if (justCreated || justDuplicated) {
      setSearchParams({}, { replace: true })
    }
  }

  function handleUpdateSale(payload: SaleCreateRequest) {
    setSaleSavedMessage(null)
    clearUrlHints()
    updateSaleMutation.mutate(payload, {
      onSuccess: () => {
        setSaleSavedMessage('Los datos de la venta se actualizaron correctamente.')
      },
    })
  }

  function handlePublish() {
    setSaleSavedMessage(null)
    clearUrlHints()
    publishMutation.mutate(sale.id, {
      onSuccess: () => {
        setSaleSavedMessage('Tu venta ya está publicada y visible según su horario.')
      },
    })
  }

  function handleDuplicate() {
    duplicateMutation.mutate(sale.id, {
      onSuccess: (clonedSale) => {
        navigate(`/seller/sales/${clonedSale.id}?duplicated=1`)
      },
    })
  }

  function handleConfirmCancel() {
    cancelMutation.mutate(sale.id, {
      onSuccess: () => {
        setCancelModalOpen(false)
        setSaleSavedMessage('La venta fue cancelada.')
        void queryClient.invalidateQueries({
          queryKey: RESERVATIONS_QUERY_KEYS.sellerSaleList(sale.id),
        })
      },
    })
  }

  function openNewItemModal() {
    createItemMutation.reset()
    updateItemMutation.reset()
    setEditingItem(null)
    setItemModalOpen(true)
  }

  function openEditItemModal(item: SaleItem) {
    createItemMutation.reset()
    updateItemMutation.reset()
    setEditingItem(item)
    setItemModalOpen(true)
  }

  function handleCreateItem(payload: SaleItemCreateRequest) {
    clearUrlHints()
    createItemMutation.mutate(payload, {
      onSuccess: () => {
        setItemModalOpen(false)
        setEditingItem(null)
      },
    })
  }

  function handleUpdateItem(itemId: string, payload: PatchedSaleItemUpdateRequest) {
    clearUrlHints()
    updateItemMutation.mutate(
      { itemId, payload },
      {
        onSuccess: () => {
          setItemModalOpen(false)
          setEditingItem(null)
        },
      },
    )
  }

  function handleAdjustStock(itemId: string, delta: number) {
    setAdjustErrorItemId(null)
    setAdjustingTarget({ itemId, delta })
    adjustStockMutation.mutate(
      { itemId, delta },
      {
        onError: () => {
          setAdjustErrorItemId(itemId)
        },
        onSettled: () => {
          setAdjustingTarget(null)
        },
      },
    )
  }

  function handleDeleteItem(itemId: string) {
    setDeleteErrorItemId(null)
    setDeletingItemId(itemId)
    deleteItemMutation.mutate(itemId, {
      onError: () => {
        setDeleteErrorItemId(itemId)
      },
      onSettled: () => {
        setDeletingItemId(null)
      },
    })
  }

  const itemModalSubmitting = createItemMutation.isPending || updateItemMutation.isPending
  const itemModalError = editingItem ? updateItemMutation.error : createItemMutation.error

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

      {justCreated && (
        <Alert variant="info" title="Borrador creado">
          Agrega al menos un producto activo y luego pulsa <strong>Publicar venta</strong> para que
          aparezca en el catálogo.
        </Alert>
      )}

      {justDuplicated && (
        <Alert variant="warning" title="Venta duplicada como borrador">
          Revisa y actualiza las fechas, ubicación y stock inicial antes de publicar esta nueva
          edición.
        </Alert>
      )}

      {saleSavedMessage && <Alert variant="success">{saleSavedMessage}</Alert>}
      {publishMutation.isError && (
        <Alert variant="error">{getErrorMessage(publishMutation.error)}</Alert>
      )}
      {duplicateMutation.isError && (
        <Alert variant="error">{getErrorMessage(duplicateMutation.error)}</Alert>
      )}

      {/* Resumen de la venta y acciones principales */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SaleStatusBadge sale={sale} />
          {countdownMeta && (
            <span className="text-xs font-bold text-brand-700">
              <Countdown
                targetIso={countdownMeta.targetIso}
                serverTimeIso={serverTimeIso}
                prefix={countdownMeta.prefix}
                expiredLabel={countdownMeta.expiredLabel}
              />
            </span>
          )}
        </div>

        <h1 className="mt-2 text-xl font-extrabold tracking-tight text-ink-900">{sale.title}</h1>
        <p className="mt-1 text-xs text-ink-500">{phaseMeta.description}</p>

        <dl className="mt-4 space-y-2 rounded-xl bg-canvas p-3.5 text-xs">
          <div className="grid grid-cols-[84px_1fr] gap-2">
            <dt className="font-bold uppercase tracking-wide text-ink-500">Horario</dt>
            <dd className="font-semibold text-ink-900">
              {formatEcuadorSaleSchedule(sale.starts_at, sale.ends_at)}
            </dd>
          </div>
          <div className="grid grid-cols-[84px_1fr] gap-2">
            <dt className="font-bold uppercase tracking-wide text-ink-500">Ubicación</dt>
            <dd className="font-semibold text-ink-900">{sale.location_text}</dd>
          </div>
          <div className="grid grid-cols-[84px_1fr] gap-2">
            <dt className="font-bold uppercase tracking-wide text-ink-500">Pago</dt>
            <dd className="font-semibold text-ink-900">
              {formatPaymentMethods(sale.accepted_payment_methods)}
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {sale.status === 'DRAFT' && (
            <Button
              type="button"
              size="lg"
              fullWidth
              loading={publishMutation.isPending}
              disabled={activeItemsCount === 0}
              onClick={handlePublish}
              className="sm:flex-1"
            >
              Publicar venta
            </Button>
          )}

          <Button
            type="button"
            variant="secondary"
            size="md"
            loading={duplicateMutation.isPending}
            onClick={handleDuplicate}
            className="sm:flex-1"
          >
            Duplicar venta
          </Button>

          {cancellable && (
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => {
                cancelMutation.reset()
                setCancelModalOpen(true)
              }}
              className="text-feedback-error hover:bg-feedback-error-bg"
            >
              Cancelar venta
            </Button>
          )}
        </div>

        {sale.status === 'DRAFT' && activeItemsCount === 0 && (
          <p className="mt-2 text-xs font-medium text-stock-low">
            Necesitas al menos 1 producto activo para habilitar la publicación.
          </p>
        )}
      </section>

      {/* Productos */}
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink-900">
              Productos ({sortedItems.length})
            </h2>
            <p className="text-xs text-ink-500">
              {stockAdjustable
                ? 'Ajusta el stock disponible con −1, +1 o +5 sin reemplazar el total inicial.'
                : 'Agrega 1 producto para reserva directa o varios productos en la misma venta.'}
            </p>
          </div>

          {editable && (
            <Button type="button" size="md" onClick={openNewItemModal}>
              + Agregar producto
            </Button>
          )}
        </div>

        {sortedItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-canvas p-5 text-center">
            <p className="text-sm font-semibold text-ink-900">Aún no hay productos en esta venta</p>
            <p className="mt-1 text-xs text-ink-500">
              Agrega tu primer producto con precio, stock inicial y foto opcional (máx. 3 MB).
            </p>
            {editable && (
              <Button type="button" size="md" className="mt-3" onClick={openNewItemModal}>
                + Agregar primer producto
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {sortedItems.map((item) => (
              <SaleItemCard
                key={item.id}
                item={item}
                editable={editable}
                stockAdjustable={stockAdjustable}
                isPublished={sale.status === 'PUBLISHED'}
                isAdjustingStock={
                  adjustStockMutation.isPending && adjustingTarget?.itemId === item.id
                }
                adjustingDelta={
                  adjustingTarget?.itemId === item.id ? adjustingTarget.delta : null
                }
                adjustError={adjustErrorItemId === item.id ? adjustStockMutation.error : null}
                isDeleting={deleteItemMutation.isPending && deletingItemId === item.id}
                deleteError={deleteErrorItemId === item.id ? deleteItemMutation.error : null}
                onAdjustStock={handleAdjustStock}
                onEdit={openEditItemModal}
                onDelete={handleDeleteItem}
              />
            ))}
          </div>
        )}
      </section>

      {/* Edición de datos generales de la venta */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-bold text-ink-900">Datos de la venta</h2>
        <p className="mt-1 text-xs text-ink-500">
          {editable
            ? 'Puedes actualizar título, descripción, punto de entrega, horario y métodos de pago.'
            : 'Esta venta ya no admite cambios en sus datos generales.'}
        </p>

        <div className="mt-4">
          <SaleForm
            key={`${sale.id}-${sale.updated_at}`}
            initialSale={sale}
            submitLabel="Guardar cambios de la venta"
            isSubmitting={updateSaleMutation.isPending}
            submitError={updateSaleMutation.error}
            disabled={!editable}
            onSubmit={handleUpdateSale}
          />
        </div>
      </section>

      {/* Panel de reservas del vendedor (Orden 4) */}
      <SellerSaleReservationsPanel sale={sale} />

      {/* Modal crear / editar producto */}
      <SaleItemFormModal
        open={itemModalOpen}
        saleStatus={sale.status}
        editingItem={editingItem}
        isSubmitting={itemModalSubmitting}
        submitError={itemModalError}
        onClose={() => {
          if (!itemModalSubmitting) {
            setItemModalOpen(false)
            setEditingItem(null)
          }
        }}
        onCreate={handleCreateItem}
        onUpdate={handleUpdateItem}
      />

      {/* Modal confirmar cancelación de venta */}
      <Modal
        open={cancelModalOpen}
        onClose={() => {
          if (!cancelMutation.isPending) {
            setCancelModalOpen(false)
          }
        }}
        title="¿Cancelar esta venta?"
        description={
          sale.status === 'PUBLISHED'
            ? 'La venta dejará de estar disponible para nuevos compradores y esta acción no se puede deshacer.'
            : 'El borrador quedará marcado como cancelado y no podrá publicarse después.'
        }
      >
        <div className="space-y-4">
          {cancelMutation.isError && (
            <Alert variant="error">{getErrorMessage(cancelMutation.error)}</Alert>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="secondary"
              fullWidth
              disabled={cancelMutation.isPending}
              onClick={() => setCancelModalOpen(false)}
            >
              Volver
            </Button>
            <Button
              type="button"
              variant="danger"
              fullWidth
              loading={cancelMutation.isPending}
              onClick={handleConfirmCancel}
            >
              Sí, cancelar venta
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
