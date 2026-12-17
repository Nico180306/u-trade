import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '../../../api/client'
import { Alert, ProgressSteps } from '../../../shared/components'
import { getErrorMessage } from '../../../shared/utils/errorMessages'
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
import { calculateLineSubtotal, generateClientRequestId } from '../constants'
import { RESERVATION_STEPS } from '../summary'
import { ProductCard } from './ProductCard'
import { ProductDetailSheet } from './ProductDetailSheet'
import { ReservationConfirmModal, type SelectedSaleItem } from './ReservationConfirmModal'
import { StickyCheckoutBar } from './StickyCheckoutBar'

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
  const [inspectedItemId, setInspectedItemId] = useState<string | null>(null)
  const [confirmedReservation, setConfirmedReservation] = useState<ReservationDetail | null>(null)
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
          setJustVerifiedEmail(false)
          setIdempotency({ signature: '', key: generateClientRequestId() })
          // Primero se muestra "¡Reserva confirmada!" en el modal; el efecto de abajo navega.
          setConfirmedReservation(reservation)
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

  // Pantalla breve de éxito en el modal antes de pasar al paso 3 (detalle de la reserva).
  useEffect(() => {
    if (!confirmedReservation) return
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(
      () => {
        setConfirmModalOpen(false)
        setConfirmedReservation(null)
        if (onReserved) {
          onReserved(confirmedReservation)
        } else {
          navigate(`/my-reservations/${confirmedReservation.id}`, {
            state: { justCreated: true },
          })
        }
      },
      prefersReducedMotion ? 400 : 1200,
    )
    return () => window.clearTimeout(timer)
  }, [confirmedReservation, navigate, onReserved])

  const activeUserEmail =
    user?.email ?? queryClient.getQueryData<UserMe | null>(AUTH_QUERY_KEYS.me)?.email ?? ''

  const inspectedItem = inspectedItemId
    ? sortedItems.find((item) => item.id === inspectedItemId) ?? null
    : null
  const inspectedMax = inspectedItem ? getMaxSelectableForItem(inspectedItem) : 0
  const inspectedMin = isSingleProductMode && inspectedMax >= 1 ? 1 : 0

  if (sortedItems.length === 0) {
    return (
      <section className="rounded-3xl bg-surface p-5 shadow-soft">
        <h2 className="font-display text-xl font-semibold text-ink-900">Productos</h2>
        <p className="mt-2 text-sm text-ink-700">
          Esta venta aún no tiene productos disponibles para reservar.
        </p>
      </section>
    )
  }

  const showCheckoutBar = hasAnyAvailableStock && !isOwnSale

  return (
    <div>
      <section aria-labelledby="choose-products-heading" className="space-y-4">
        <div className="space-y-3">
          <div>
            <h2 id="choose-products-heading" className="font-display text-lg font-semibold text-ink-900">
              {isSingleProductMode ? 'Elige la cantidad' : 'Elige tus productos'}
            </h2>
            <p className="mt-0.5 text-sm text-ink-500">
              {isSingleProductMode
                ? 'Aparta tu pedido en segundos y paga al retirar.'
                : 'Ajusta las cantidades y reserva todo junto.'}
            </p>
          </div>
          {showCheckoutBar && (
            <ProgressSteps
              variant="compact"
              steps={RESERVATION_STEPS}
              currentIndex={0}
              label="Progreso de tu reserva"
            />
          )}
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

        <ul className="space-y-3">
          {sortedItems.map((item) => {
            const maxAllowed = getMaxSelectableForItem(item)
            return (
              <li key={item.id}>
                <ProductCard
                  item={item}
                  quantity={effectiveQuantities[item.id] ?? 0}
                  min={isSingleProductMode && maxAllowed >= 1 ? 1 : 0}
                  max={maxAllowed}
                  disabled={isOwnSale}
                  onQuantityChange={(nextQuantity) => updateItemQuantity(item, nextQuantity)}
                  onInspect={() => setInspectedItemId(item.id)}
                />
              </li>
            )
          })}
        </ul>
      </section>

      {showCheckoutBar && (
        <StickyCheckoutBar
          totalAmount={totalAmount}
          totalUnits={totalUnits}
          actionLabel="Revisar y reservar"
          disabled={totalUnits === 0 || createMutation.isPending}
          loading={createMutation.isPending}
          onAction={handleStartReserve}
        />
      )}

      <ProductDetailSheet
        item={inspectedItem}
        currentQuantity={inspectedItem ? (effectiveQuantities[inspectedItem.id] ?? 0) : 0}
        min={inspectedMin}
        max={inspectedMax}
        disabled={isOwnSale}
        onClose={() => setInspectedItemId(null)}
        onConfirmQuantity={(nextQuantity) => {
          if (inspectedItem) {
            updateItemQuantity(inspectedItem, nextQuantity)
          }
        }}
      />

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
        succeeded={confirmedReservation !== null}
        onClose={() => setConfirmModalOpen(false)}
        onConfirm={() => submitReservation(selectedItems)}
      />
    </div>
  )
}
