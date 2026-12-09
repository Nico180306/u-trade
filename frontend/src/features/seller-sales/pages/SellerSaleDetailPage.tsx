import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Alert, BottomSheet, Countdown, ProgressSteps, Skeleton } from '../../../shared/components'
import { BackButton } from '../../../shared/components/BackButton'
import { Toast } from '../../../shared/components/Toast'
import { AlertTriangleIcon } from '../../../shared/components/icons'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import { useServerClock } from '../../../shared/hooks/useServerClock'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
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
  type Sale,
  type SaleCreateRequest,
  type SaleItem,
  type SaleItemCreateRequest,
} from '../api'
import { SaleActionsMenu } from '../components/dashboard/SaleActionsMenu'
import { ProductRow } from '../components/manage/ProductRow'
import { ProductsSection } from '../components/manage/ProductsSection'
import { PublishChecklist, type ChecklistStep } from '../components/manage/PublishChecklist'
import { SaleEditSheet } from '../components/manage/SaleEditSheet'
import { SaleSummaryCard } from '../components/manage/SaleSummaryCard'
import { SaleItemFormModal } from '../components/SaleItemFormModal'
import {
  getCountdownTargetForSale,
  getSalePhaseBadgeMeta,
  isSaleCancellable,
  isSaleEditable,
  isSaleStockAdjustable,
} from '../constants'
import { SALE_CREATION_STEPS } from '../saleSteps'

const TOAST_MS = 2600

/** Aparición escalonada de las tarjetas (60 ms entre una y otra). */
const stagger = (index: number) => ({ animationDelay: `${index * 60}ms` })

function SaleStatusPill({ sale }: { sale: Pick<Sale, 'status' | 'phase'> }) {
  const meta = getSalePhaseBadgeMeta(sale)
  return (
    <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-surface px-2.5 text-xs font-semibold text-ink-900 shadow-xs">
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  )
}

function DetailSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Cargando gestión de venta…</span>
      <Skeleton className="h-11 w-36 rounded-full" />
      <div className="space-y-2">
        <Skeleton className="h-1 w-full rounded-full" />
        <Skeleton className="h-8 w-3/4 rounded-xl" />
        <Skeleton className="h-4 w-32 rounded-lg" />
      </div>
      <div className="space-y-3 rounded-3xl bg-surface p-5 shadow-soft">
        <Skeleton className="h-5 w-40 rounded-lg" />
        <Skeleton className="h-1.5 w-full rounded-full" />
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-center gap-3">
            <Skeleton className="h-7 w-7 rounded-full" />
            <Skeleton className="h-4 w-48 rounded-lg" />
          </div>
        ))}
        <Skeleton className="h-[52px] w-full rounded-2xl" />
      </div>
      <div className="space-y-3 rounded-3xl bg-surface p-5 shadow-soft">
        <Skeleton className="h-5 w-28 rounded-lg" />
        <Skeleton className="h-20 w-full rounded-2xl" />
      </div>
    </div>
  )
}

export function SellerSaleDetailPage() {
  const { id: saleId } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()

  const justCreated = searchParams.get('created') === '1'
  const justDuplicated = searchParams.get('duplicated') === '1'

  const saleQuery = useSellerSale(saleId)
  const healthQuery = useHealth()
  // Hora del servidor (no la del teléfono) para saber si el cierre ya pasó.
  const { nowMs } = useServerClock(healthQuery.data?.server_time ?? null, 30_000)
  usePageTitle(saleQuery.data ? `${saleQuery.data.title} · Gestionar venta` : 'Gestionar venta')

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
  const [productResetKey, setProductResetKey] = useState(0)
  const [editSheetOpen, setEditSheetOpen] = useState(false)
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [adjustingTarget, setAdjustingTarget] = useState<{ itemId: string; delta: number } | null>(null)
  const [adjustErrorItemId, setAdjustErrorItemId] = useState<string | null>(null)
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null)
  const [deleteErrorItemId, setDeleteErrorItemId] = useState<string | null>(null)
  const [togglingItemId, setTogglingItemId] = useState<string | null>(null)
  const [toggleErrorItemId, setToggleErrorItemId] = useState<string | null>(null)

  const sortedItems = useMemo(() => {
    const items = saleQuery.data?.items ?? []
    return [...items].sort((a, b) => a.display_order - b.display_order)
  }, [saleQuery.data?.items])

  useEffect(() => {
    if (!toastMessage) return
    const timer = window.setTimeout(() => setToastMessage(null), TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [toastMessage])

  if (!saleId) {
    return (
      <Alert variant="error" title="Venta no especificada">
        No pudimos identificar la venta solicitada.
      </Alert>
    )
  }

  if (saleQuery.isPending) {
    return <DetailSkeleton />
  }

  if (saleQuery.isError) {
    return (
      <div className="space-y-4">
        <BackButton to="/seller/sales" label="Mis ventas" ariaLabel="Volver a mis ventas" />
        <Alert variant="error" title="No pudimos cargar esta venta">
          <p>{getErrorMessage(saleQuery.error)}</p>
        </Alert>
      </div>
    )
  }

  const sale = saleQuery.data
  const phaseMeta = getSalePhaseBadgeMeta(sale)
  const isDraft = sale.status === 'DRAFT'
  const editable = isSaleEditable(sale)
  const stockAdjustable = isSaleStockAdjustable(sale)
  const cancellable = isSaleCancellable(sale)
  const activeItemsCount = sortedItems.filter((item) => item.is_active).length
  const countdownMeta = getCountdownTargetForSale(sale)
  const serverTimeIso = healthQuery.data?.server_time ?? null

  // Mismas condiciones que exige el backend para publicar.
  const startsMs = Date.parse(sale.starts_at)
  const endsMs = Date.parse(sale.ends_at)
  const checklist: ChecklistStep[] = [
    {
      key: 'details',
      label: 'Datos de la venta',
      done: Boolean(sale.title.trim() && sale.location_text.trim() && sale.accepted_payment_methods.length > 0),
      missingText: 'completar los datos de la venta',
    },
    {
      key: 'products',
      label: 'Agregar al menos 1 producto',
      done: activeItemsCount > 0,
      missingText: 'agregar un producto',
    },
    {
      key: 'schedule',
      label: 'Horario válido',
      done: endsMs > startsMs && endsMs > nowMs,
      missingText: 'ajustar el horario (el cierre debe ser futuro)',
    },
  ]

  function showToast(message: string) {
    setToastMessage(message)
  }

  function clearUrlHints() {
    if (justCreated || justDuplicated) {
      setSearchParams({}, { replace: true })
    }
  }

  function handleUpdateSale(payload: SaleCreateRequest) {
    clearUrlHints()
    updateSaleMutation.mutate(payload, {
      onSuccess: () => {
        setEditSheetOpen(false)
        showToast('Cambios guardados')
      },
    })
  }

  function handlePublish() {
    clearUrlHints()
    publishMutation.mutate(sale.id, {
      onSuccess: () => {
        window.scrollTo({ top: 0, behavior: 'smooth' })
        showToast('¡Venta publicada!')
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
        showToast('La venta fue cancelada')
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

  function openEditSheet() {
    updateSaleMutation.reset()
    setEditSheetOpen(true)
  }

  function handleCreateItem(payload: SaleItemCreateRequest, options?: { addAnother?: boolean }) {
    clearUrlHints()
    createItemMutation.mutate(payload, {
      onSuccess: () => {
        if (options?.addAnother) {
          // La hoja sigue abierta y se limpia para el siguiente producto.
          setProductResetKey((key) => key + 1)
          showToast('Producto guardado. Agrega el siguiente.')
          return
        }
        setItemModalOpen(false)
        setEditingItem(null)
        showToast('Producto agregado')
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
          showToast('Producto actualizado')
        },
      },
    )
  }

  function handleToggleItemActive(item: SaleItem) {
    setToggleErrorItemId(null)
    setTogglingItemId(item.id)
    updateItemMutation.mutate(
      { itemId: item.id, payload: { is_active: !item.is_active } },
      {
        onSuccess: () => showToast(item.is_active ? 'Producto oculto' : 'Producto visible'),
        onError: () => setToggleErrorItemId(item.id),
        onSettled: () => setTogglingItemId(null),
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
      onSuccess: () => showToast('Producto eliminado'),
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
  // Con borrador, la lista de publicación va primero y empuja el resto un lugar.
  const firstCard = isDraft ? 1 : 0

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <BackButton to="/seller/sales" label="Mis ventas" ariaLabel="Volver a mis ventas" />
        <SaleActionsMenu
          saleId={sale.id}
          saleTitle={sale.title}
          isPublished={sale.status === 'PUBLISHED'}
          onDuplicate={handleDuplicate}
          duplicating={duplicateMutation.isPending}
          onCancel={
            cancellable
              ? () => {
                  cancelMutation.reset()
                  setCancelModalOpen(true)
                }
              : undefined
          }
        />
      </div>

      <header className="space-y-3">
        {isDraft && (
          <ProgressSteps
            steps={SALE_CREATION_STEPS}
            currentIndex={1}
            label="Pasos para crear tu venta"
            variant="compact"
          />
        )}
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <h1 className="font-display text-2xl leading-tight font-bold tracking-tight break-words text-ink-900">
              {sale.title}
            </h1>
            <SaleStatusPill sale={sale} />
          </div>
          <p className="mt-1 text-[13px] text-ink-500">
            {isDraft ? (
              'Solo visible para ti'
            ) : countdownMeta ? (
              <span className="font-semibold text-brand-700">
                <Countdown
                  targetIso={countdownMeta.targetIso}
                  serverTimeIso={serverTimeIso}
                  prefix={countdownMeta.prefix}
                  expiredLabel={countdownMeta.expiredLabel}
                />
              </span>
            ) : (
              phaseMeta.description
            )}
          </p>
        </div>
      </header>

      {duplicateMutation.isError && <Alert variant="error">{getErrorMessage(duplicateMutation.error)}</Alert>}

      {isDraft && (
        <PublishChecklist
          className="card-enter"
          style={stagger(0)}
          steps={checklist}
          publishing={publishMutation.isPending}
          onPublish={handlePublish}
          error={publishMutation.isError ? getErrorMessage(publishMutation.error) : null}
          notice={
            justDuplicated ? (
              <p className="flex items-start gap-2 rounded-2xl bg-accent-100 px-3 py-2.5 text-[13px] text-accent-800">
                <AlertTriangleIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                Es una copia: revisa fechas, lugar y stock antes de publicar.
              </p>
            ) : undefined
          }
        />
      )}

      <ProductsSection
        className="card-enter"
        style={stagger(firstCard)}
        count={sortedItems.length}
        editable={editable}
        hint={
          stockAdjustable
            ? 'Ajusta el stock con −1, +1 o +5 sin cambiar el total inicial.'
            : 'Una venta puede tener uno o varios productos.'
        }
        onAdd={openNewItemModal}
      >
        {sortedItems.map((item) => (
          <ProductRow
            key={item.id}
            item={item}
            editable={editable}
            stockAdjustable={stockAdjustable}
            isPublished={sale.status === 'PUBLISHED'}
            isAdjustingStock={adjustStockMutation.isPending && adjustingTarget?.itemId === item.id}
            adjustingDelta={adjustingTarget?.itemId === item.id ? adjustingTarget.delta : null}
            adjustError={adjustErrorItemId === item.id ? adjustStockMutation.error : null}
            isDeleting={deleteItemMutation.isPending && deletingItemId === item.id}
            deleteError={deleteErrorItemId === item.id ? deleteItemMutation.error : null}
            isToggling={togglingItemId === item.id}
            toggleError={toggleErrorItemId === item.id ? updateItemMutation.error : null}
            onAdjustStock={handleAdjustStock}
            onEdit={openEditItemModal}
            onToggleActive={handleToggleItemActive}
            onDelete={handleDeleteItem}
          />
        ))}
      </ProductsSection>

      <SaleSummaryCard
        className="card-enter"
        style={stagger(firstCard + 1)}
        sale={sale}
        nowMs={nowMs}
        onEdit={editable ? openEditSheet : undefined}
      />

      <div className="card-enter" style={stagger(firstCard + 2)}>
        <SellerSaleReservationsPanel sale={sale} />
      </div>

      <SaleEditSheet
        open={editSheetOpen}
        sale={sale}
        isSubmitting={updateSaleMutation.isPending}
        submitError={updateSaleMutation.error}
        onClose={() => {
          if (!updateSaleMutation.isPending) setEditSheetOpen(false)
        }}
        onSubmit={handleUpdateSale}
      />

      <SaleItemFormModal
        open={itemModalOpen}
        saleStatus={sale.status}
        editingItem={editingItem}
        isSubmitting={itemModalSubmitting}
        submitError={itemModalError}
        resetKey={productResetKey}
        onClose={() => {
          if (!itemModalSubmitting) {
            setItemModalOpen(false)
            setEditingItem(null)
          }
        }}
        onCreate={handleCreateItem}
        onUpdate={handleUpdateItem}
      />

      <BottomSheet
        open={cancelModalOpen}
        onClose={() => {
          if (!cancelMutation.isPending) setCancelModalOpen(false)
        }}
        dismissible={!cancelMutation.isPending}
        title="¿Cancelar esta venta?"
        description={
          sale.status === 'PUBLISHED'
            ? 'La venta dejará de estar disponible para nuevos compradores y esta acción no se puede deshacer.'
            : 'El borrador quedará marcado como cancelado y no podrá publicarse después.'
        }
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              autoFocus
              disabled={cancelMutation.isPending}
              onClick={() => setCancelModalOpen(false)}
              className="h-12 cursor-pointer rounded-2xl bg-canvas text-sm font-semibold text-ink-900 hover:bg-line disabled:cursor-not-allowed"
            >
              Volver
            </button>
            <button
              type="button"
              aria-busy={cancelMutation.isPending || undefined}
              disabled={cancelMutation.isPending}
              onClick={handleConfirmCancel}
              className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-feedback-error text-sm font-semibold text-white hover:opacity-90 disabled:cursor-wait"
            >
              {cancelMutation.isPending && (
                <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              )}
              Sí, cancelar venta
            </button>
          </div>
        }
      >
        {cancelMutation.isError ? (
          <p role="alert" className="text-sm font-medium text-feedback-error">
            {getErrorMessage(cancelMutation.error)}
          </p>
        ) : sale.status === 'PUBLISHED' ? (
          <p className="text-sm text-ink-700">Las reservas confirmadas se cancelan, el stock vuelve y los compradores no reciben strike.</p>
        ) : null}
      </BottomSheet>

      <Toast message={toastMessage} />
    </div>
  )
}
