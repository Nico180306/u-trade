import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '../../../api/client'
import { Alert, Badge, Button } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
import { formatUSD } from '../../../shared/utils/format'
import type { UserMe } from '../../auth/api'
import { AuthModal } from '../../auth/components/AuthModal'
import { AUTH_QUERY_KEYS, useCurrentUser } from '../../auth/hooks'
import { BuyerEmailVerificationModal } from '../../seller-onboarding/components/BuyerEmailVerificationModal'
import {
  useCreateReservation,
  type PublicSaleDetail,
  type PublicSaleItem,
  type ReservationDetail,
} from '../api'
import {
  calculateLineSubtotal,
  formatReservationPaymentMethods,
  generateClientRequestId,
  getPublicItemStockMeta,
  MAX_ACTIVE_RESERVATIONS_PER_BUYER,
} from '../constants'
import { ReservationConfirmModal, type SelectedSaleItem } from './ReservationConfirmModal'

export interface QuickReservePanelProps {
  sale: PublicSaleDetail
  /** Callback opcional tras confirmar (201/200). Por defecto navega a `/my-reservations/:id`. */
  onReserved?: (reservation: ReservationDetail) => void
}

function getMaxSelectableForItem(item: PublicSaleItem): number {
  return Math.max(0, Math.min(item.available_stock, item.max_per_buyer))
}

function buildPayloadSignature(entries: SelectedSaleItem[]): string {
  return [...entries]
    .sort((a, b) => a.item.id.localeCompare(b.item.id))
    .map((entry) => `${entry.item.id}:${entry.quantity}`)
    .join('|')
}

export function QuickReservePanel({ sale, onReserved }: QuickReservePanelProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: user } = useCurrentUser()
  const createMutation = useCreateReservation()

  const sortedItems = useMemo(
    () => [...sale.items].sort((a, b) => a.display_order - b.display_order),
    [sale.items],
  )
  const isSingleProductMode = sortedItems.length === 1
  const singleItem = isSingleProductMode ? sortedItems[0] : null

  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    if (sortedItems.length === 1) {
      const first = sortedItems[0]
      return { [first.id]: getMaxSelectableForItem(first) >= 1 ? 1 : 0 }
    }
    return {}
  })

  // Idempotencia: conservar el mismo UUID mientras el payload no cambie; regenerar si cambia.
  const [idempotency, setIdempotency] = useState<{ signature: string; key: string }>(() => ({
    signature: '',
    key: generateClientRequestId(),
  }))

  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [otpModalOpen, setOtpModalOpen] = useState(false)
  const [confirmModalOpen, setConfirmModalOpen] = useState(false)
  const [autoSubmitAfterOtp, setAutoSubmitAfterOtp] = useState(false)
  const [justVerifiedEmail, setJustVerifiedEmail] = useState(false)

  const isOwnSale = Boolean(user?.seller_profile_id && user.seller_profile_id === sale.seller.id)
  const hasAnyAvailableStock = sortedItems.some((item) => getMaxSelectableForItem(item) > 0)

  const effectiveQuantities = useMemo(() => {
    const next: Record<string, number> = {}
    for (const item of sortedItems) {
      const maxAllowed = getMaxSelectableForItem(item)
      const fallbackQty = isSingleProductMode && maxAllowed >= 1 ? 1 : 0
      const rawQty = quantities[item.id] ?? fallbackQty
      if (isSingleProductMode && maxAllowed >= 1) {
        next[item.id] = Math.min(maxAllowed, Math.max(1, rawQty))
      } else {
        next[item.id] = Math.min(maxAllowed, Math.max(0, rawQty))
      }
    }
    return next
  }, [isSingleProductMode, quantities, sortedItems])

  const selectedItems = useMemo<SelectedSaleItem[]>(
    () =>
      sortedItems
        .map((item) => ({ item, quantity: effectiveQuantities[item.id] ?? 0 }))
        .filter((entry) => entry.quantity > 0),
    [effectiveQuantities, sortedItems],
  )

  const totalUnits = useMemo(
    () => selectedItems.reduce((sum, entry) => sum + entry.quantity, 0),
    [selectedItems],
  )

  const totalAmount = useMemo(
    () =>
      selectedItems.reduce(
        (sum, entry) => sum + calculateLineSubtotal(entry.item.unit_price, entry.quantity),
        0,
      ),
    [selectedItems],
  )

  function resolveClientRequestId(entries: SelectedSaleItem[]): string {
    const signature = buildPayloadSignature(entries)
    if (idempotency.signature === signature) {
      return idempotency.key
    }
    const nextKey = idempotency.signature === '' ? idempotency.key : generateClientRequestId()
    setIdempotency({ signature, key: nextKey })
    return nextKey
  }

  function updateItemQuantity(item: PublicSaleItem, nextQuantity: number) {
    const maxAllowed = getMaxSelectableForItem(item)
    const minAllowed = isSingleProductMode && maxAllowed >= 1 ? 1 : 0
    const clamped = Math.min(maxAllowed, Math.max(minAllowed, nextQuantity))

    setQuantities((prev) => ({
      ...prev,
      [item.id]: clamped,
    }))
    // Al modificar cantidades, generamos una nueva llave para evitar 409 IDEMPOTENCY_KEY_REUSED.
    setIdempotency({ signature: '', key: generateClientRequestId() })
    if (createMutation.isError) {
      createMutation.reset()
    }
  }

  function submitReservation(entries: SelectedSaleItem[] = selectedItems) {
    if (entries.length === 0 || isOwnSale) {
      return
    }

    const idempotencyKey = resolveClientRequestId(entries)

    createMutation.mutate(
      {
        payload: {
          sale_id: sale.id,
          client_request_id: idempotencyKey,
          items: entries.map((entry) => ({
            sale_item_id: entry.item.id,
            quantity: entry.quantity,
          })),
        },
        idempotencyKey,
      },
      {
        onSuccess: (reservation) => {
          setConfirmModalOpen(false)
          setJustVerifiedEmail(false)
          setIdempotency({ signature: '', key: generateClientRequestId() })
          if (onReserved) {
            onReserved(reservation)
          } else {
            navigate(`/my-reservations/${reservation.id}`, {
              state: { justCreated: true },
            })
          }
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') {
            setConfirmModalOpen(false)
            setAutoSubmitAfterOtp(true)
            setOtpModalOpen(true)
            return
          }
          if (error instanceof ApiError && error.code === 'IDEMPOTENCY_KEY_REUSED') {
            setIdempotency({ signature: '', key: generateClientRequestId() })
          }
        },
      },
    )
  }

  function handleStartReserve() {
    if (selectedItems.length === 0 || isOwnSale) {
      return
    }
    createMutation.reset()
    setJustVerifiedEmail(false)

    if (!user) {
      setAuthModalOpen(true)
      return
    }

    if (!user.is_email_verified) {
      setAutoSubmitAfterOtp(false)
      setOtpModalOpen(true)
      return
    }

    setConfirmModalOpen(true)
  }

  function handleAuthenticated() {
    setAuthModalOpen(false)
    const authenticatedUser = queryClient.getQueryData<UserMe | null>(AUTH_QUERY_KEYS.me)
    if (!authenticatedUser) {
      return
    }
    if (authenticatedUser.seller_profile_id === sale.seller.id) {
      return
    }
    if (!authenticatedUser.is_email_verified) {
      setAutoSubmitAfterOtp(false)
      setOtpModalOpen(true)
      return
    }
    setConfirmModalOpen(true)
  }

  function handleEmailVerified() {
    setOtpModalOpen(false)
    setJustVerifiedEmail(true)
    if (autoSubmitAfterOtp) {
      setAutoSubmitAfterOtp(false)
      setConfirmModalOpen(true)
      submitReservation(selectedItems)
      return
    }
    setConfirmModalOpen(true)
  }

  const activeUserEmail =
    user?.email ?? queryClient.getQueryData<UserMe | null>(AUTH_QUERY_KEYS.me)?.email ?? ''

  const singleItemMaxAllowed = singleItem ? getMaxSelectableForItem(singleItem) : 0
  const singleItemQty = singleItem ? (effectiveQuantities[singleItem.id] ?? 0) : 0
  const singleItemStockMeta = singleItem
    ? getPublicItemStockMeta(singleItem.available_stock)
    : null
  const singleItemSubtotal = singleItem
    ? calculateLineSubtotal(singleItem.unit_price, singleItemQty)
    : 0

  if (sortedItems.length === 0) {
    return (
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-bold text-ink-900">Reserva rápida</h2>
        <p className="mt-2 text-sm text-ink-700">
          Esta venta aún no tiene productos disponibles para reservar.
        </p>
      </section>
    )
  }

  const showMultiProductBottomBar =
    !isSingleProductMode && hasAnyAvailableStock && !isOwnSale

  return (
    <div className={showMultiProductBottomBar ? 'space-y-4 pb-24' : 'space-y-4'}>
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-ink-900">
              {isSingleProductMode ? 'Reserva directa' : 'Elige tus productos'}
            </h2>
            <p className="mt-0.5 text-xs text-ink-500">
              {isSingleProductMode
                ? 'Selecciona la cantidad y aparta tu pedido en segundos.'
                : 'Ajusta las cantidades y confirma todo en una sola reserva.'}
            </p>
          </div>
          <Badge variant="neutral">Máx. {MAX_ACTIVE_RESERVATIONS_PER_BUYER} activas</Badge>
        </div>

        {/* Aviso de pago 100% fuera de U-Trade */}
        <div className="rounded-xl border border-brand-100 bg-brand-50 px-3.5 py-2.5 text-xs leading-relaxed text-brand-900">
          <p className="font-bold">Pago presencial fuera de U-Trade</p>
          <p className="mt-0.5">
            Métodos aceptados:{' '}
            <strong>{formatReservationPaymentMethods(sale.accepted_payment_methods)}</strong>. Pagarás
            directamente al vendedor al retirar tu pedido.
          </p>
        </div>

        {isOwnSale && (
          <Alert variant="warning">
            Esta es tu propia venta. No puedes reservar productos de tu propio emprendimiento.
          </Alert>
        )}

        {!hasAnyAvailableStock && (
          <Alert variant="warning" title="Stock agotado">
            Todos los productos de esta venta están agotados por ahora.
          </Alert>
        )}

        {createMutation.isError && !confirmModalOpen && (
          <Alert variant="error">{getErrorMessage(createMutation.error)}</Alert>
        )}

        {/* MODO 1 SOLO PRODUCTO ACTIVO (SIN CARRITO) */}
        {isSingleProductMode && singleItem && singleItemStockMeta ? (
          <div className="space-y-4">
            <article className="rounded-xl border border-line bg-canvas p-3.5">
              <div className="flex gap-3">
                {singleItem.image_url && (
                  <img
                    src={singleItem.image_url}
                    alt={singleItem.name}
                    loading="lazy"
                    className="h-20 w-20 shrink-0 rounded-xl border border-line object-cover"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-ink-900">{singleItem.name}</h3>
                    <p className="text-base font-extrabold text-brand-700 tabular-nums">
                      {formatUSD(singleItem.unit_price)}
                    </p>
                  </div>
                  {singleItem.description && (
                    <p className="text-sm leading-relaxed text-ink-700">{singleItem.description}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <Badge variant={singleItemStockMeta.variant}>{singleItemStockMeta.label}</Badge>
                    <span className="text-xs font-medium text-ink-500">
                      Hasta {singleItem.max_per_buyer} por comprador
                    </span>
                  </div>
                </div>
              </div>

              {singleItemMaxAllowed > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3.5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-ink-500">
                      Cantidad
                    </p>
                    <p
                      role="status"
                      aria-live="polite"
                      aria-atomic="true"
                      className="text-sm font-bold text-ink-900 tabular-nums"
                    >
                      Total: {formatUSD(singleItemSubtotal)}
                    </p>
                  </div>

                  <div
                    className="inline-flex items-center gap-2"
                    role="group"
                    aria-label={`Cantidad para ${singleItem.name}`}
                  >
                    <button
                      type="button"
                      onClick={() => updateItemQuantity(singleItem, singleItemQty - 1)}
                      disabled={singleItemQty <= 1 || isOwnSale}
                      aria-label={`Disminuir cantidad de ${singleItem.name}`}
                      className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border border-ink-500 bg-surface text-lg font-bold text-ink-900 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      −
                    </button>
                    <span className="min-w-10 text-center text-base font-extrabold text-ink-900 tabular-nums">
                      {singleItemQty}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateItemQuantity(singleItem, singleItemQty + 1)}
                      disabled={singleItemQty >= singleItemMaxAllowed || isOwnSale}
                      aria-label={`Aumentar cantidad de ${singleItem.name}`}
                      className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border border-ink-500 bg-surface text-lg font-bold text-ink-900 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
            </article>

            <Button
              type="button"
              size="lg"
              fullWidth
              disabled={singleItemMaxAllowed === 0 || isOwnSale || createMutation.isPending}
              loading={createMutation.isPending}
              onClick={handleStartReserve}
              className="bg-brand-700 hover:bg-brand-900 active:bg-brand-900"
            >
              {singleItemMaxAllowed === 0
                ? 'Agotado'
                : `Reservar ahora · ${formatUSD(singleItemSubtotal)}`}
            </Button>
          </div>
        ) : (
          /* MODO VARIOS PRODUCTOS ACTIVOS */
          <div className="space-y-3">
            {sortedItems.map((item) => {
              const maxAllowed = getMaxSelectableForItem(item)
              const currentQty = effectiveQuantities[item.id] ?? 0
              const stockMeta = getPublicItemStockMeta(item.available_stock)
              const isSelected = currentQty > 0

              return (
                <article
                  key={item.id}
                  className={[
                    'rounded-xl border p-3.5 transition-colors',
                    isSelected
                      ? 'border-brand-500 bg-brand-50/40'
                      : 'border-line bg-canvas',
                  ].join(' ')}
                >
                  <div className="flex gap-3">
                    {item.image_url && (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        loading="lazy"
                        className="h-16 w-16 shrink-0 rounded-xl border border-line object-cover"
                      />
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-ink-900 sm:text-base">{item.name}</h3>
                        <p className="text-sm font-extrabold text-brand-700 tabular-nums sm:text-base">
                          {formatUSD(item.unit_price)}
                        </p>
                      </div>

                      {item.description && (
                        <p className="text-xs leading-relaxed text-ink-700">{item.description}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <Badge variant={stockMeta.variant}>{stockMeta.label}</Badge>
                        <span className="text-xs text-ink-500">
                          Máx. {item.max_per_buyer}/persona
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-line/70 pt-3">
                    <p
                      role="status"
                      aria-live="polite"
                      aria-atomic="true"
                      className="text-xs font-semibold text-ink-700 tabular-nums"
                    >
                      {currentQty > 0
                        ? `Subtotal: ${formatUSD(calculateLineSubtotal(item.unit_price, currentQty))}`
                        : maxAllowed === 0
                          ? 'Sin stock disponible'
                          : 'Toca + para incluir'}
                    </p>

                    <div
                      className="inline-flex items-center gap-1.5"
                      role="group"
                      aria-label={`Cantidad para ${item.name}`}
                    >
                      <button
                        type="button"
                        onClick={() => updateItemQuantity(item, currentQty - 1)}
                        disabled={currentQty <= 0 || isOwnSale}
                        aria-label={`Quitar una unidad de ${item.name}`}
                        className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border border-ink-500 bg-surface text-lg font-bold text-ink-900 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        −
                      </button>
                      <span className="min-w-8 text-center text-sm font-extrabold text-ink-900 tabular-nums">
                        {currentQty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateItemQuantity(item, currentQty + 1)}
                        disabled={currentQty >= maxAllowed || isOwnSale}
                        aria-label={`Agregar una unidad de ${item.name}`}
                        className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border border-ink-500 bg-surface text-lg font-bold text-ink-900 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {/* Barra resumen fija abajo para ventas con varios productos */}
      {showMultiProductBottomBar && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 shadow-lg backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
            <div role="status" aria-live="polite" aria-atomic="true" className="min-w-0">
              <p className="text-xs font-semibold text-ink-500">
                {totalUnits === 0
                  ? 'Sin productos seleccionados'
                  : `${totalUnits} ${totalUnits === 1 ? 'unidad' : 'unidades'} · Pago presencial`}
              </p>
              <p className="text-lg font-extrabold text-ink-900 tabular-nums">
                {formatUSD(totalAmount)}
              </p>
            </div>

            <Button
              type="button"
              size="lg"
              disabled={totalUnits === 0 || isOwnSale || createMutation.isPending}
              loading={createMutation.isPending}
              onClick={handleStartReserve}
              className="shrink-0 bg-brand-700 hover:bg-brand-900 active:bg-brand-900"
            >
              Confirmar reserva
            </Button>
          </div>
        </div>
      )}

      {/* Modal Auth justo a tiempo (sin perder cantidades) */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialTab="login"
        onAuthenticated={handleAuthenticated}
      />

      {/* Modal verificación OTP comprador justo a tiempo */}
      <BuyerEmailVerificationModal
        open={otpModalOpen}
        onClose={() => {
          setOtpModalOpen(false)
          setAutoSubmitAfterOtp(false)
        }}
        userEmail={activeUserEmail}
        onVerified={handleEmailVerified}
      />

      {/* Modal de confirmación final con resumen + pago externo + límite 5 reservas */}
      <ReservationConfirmModal
        open={confirmModalOpen}
        sale={sale}
        selectedItems={selectedItems}
        totalAmount={totalAmount}
        isSubmitting={createMutation.isPending}
        submitError={createMutation.error}
        justVerifiedEmail={justVerifiedEmail}
        onClose={() => setConfirmModalOpen(false)}
        onConfirm={() => submitReservation(selectedItems)}
      />
    </div>
  )
}
