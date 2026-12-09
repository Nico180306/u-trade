import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { BottomSheet } from '../../../../shared/components'
import { AlertCircleIcon, InfoIcon } from '../../../../shared/components/icons'
import { getErrorMessage, getFieldErrors } from '../../../../shared/utils/errorMessages'
import type { PatchedSaleItemUpdateRequest, SaleItem, SaleItemCreateRequest, SaleStatus } from '../../api'
import { TextAreaField, TextField } from '../form/FormFields'
import { PhotoPicker } from './PhotoPicker'
import { PriceField } from './PriceField'
import { QuantityStepperField } from './QuantityStepperField'

export interface ProductSheetProps {
  open: boolean
  saleStatus: SaleStatus
  editingItem?: SaleItem | null
  isSubmitting: boolean
  submitError: unknown
  onClose: () => void
  /** addAnother: tras guardar, la hoja sigue abierta y vacía para el siguiente producto. */
  onCreate: (payload: SaleItemCreateRequest, options?: { addAnother?: boolean }) => void
  onUpdate: (itemId: string, payload: PatchedSaleItemUpdateRequest) => void
  /** Cambia después de "Guardar y agregar otro" para limpiar el formulario. */
  resetKey?: number
}

type FieldKey = 'name' | 'unit_price' | 'initial_stock' | 'max_per_buyer'

interface FormState {
  dirty: boolean
  canSave: boolean
  uploading: boolean
}

interface ContentProps extends Omit<ProductSheetProps, 'open' | 'onClose' | 'resetKey'> {
  formId: string
  onStateChange: (state: FormState) => void
}

function ProductForm({
  saleStatus,
  editingItem,
  isSubmitting,
  submitError,
  onCreate,
  onUpdate,
  formId,
  onStateChange,
}: ContentProps) {
  const isEditing = Boolean(editingItem)
  const isPublished = saleStatus === 'PUBLISHED'
  const lockInitialStock = isEditing && isPublished

  const initial = {
    name: editingItem?.name ?? '',
    description: editingItem?.description ?? '',
    unitPrice: editingItem?.unit_price ?? '',
    initialStock: editingItem ? String(editingItem.initial_stock) : '10',
    maxPerBuyer: editingItem ? String(editingItem.max_per_buyer) : '5',
    imageUrl: editingItem?.image_url ?? '',
    isActive: editingItem?.is_active ?? true,
  }

  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description)
  const [unitPrice, setUnitPrice] = useState(initial.unitPrice)
  const [initialStock, setInitialStock] = useState(initial.initialStock)
  const [maxPerBuyer, setMaxPerBuyer] = useState(initial.maxPerBuyer)
  const [imageUrl, setImageUrl] = useState(initial.imageUrl)
  const [imagePublicId, setImagePublicId] = useState(editingItem?.image_public_id ?? '')
  const [isActive, setIsActive] = useState(initial.isActive)
  const [uploading, setUploading] = useState(false)
  // Errores solo después de salir del campo o de intentar guardar; nunca mientras se escribe.
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({})
  const [attempted, setAttempted] = useState(false)

  const dirty =
    name !== initial.name ||
    description !== initial.description ||
    unitPrice !== initial.unitPrice ||
    initialStock !== initial.initialStock ||
    maxPerBuyer !== initial.maxPerBuyer ||
    imageUrl !== initial.imageUrl ||
    isActive !== initial.isActive

  const serverFieldErrors = getFieldErrors(submitError)

  // Mismas reglas que antes del rediseño.
  const numericPrice = Number(unitPrice.trim().replace(',', '.'))
  const parsedMaxPerBuyer = Number.parseInt(maxPerBuyer, 10)
  const parsedInitialStock = Number.parseInt(initialStock, 10)
  const liveErrors: Partial<Record<FieldKey, string>> = {}
  if (!name.trim()) liveErrors.name = 'Ingresa el nombre del producto.'
  if (!unitPrice.trim() || !Number.isFinite(numericPrice) || numericPrice <= 0) {
    liveErrors.unit_price = 'Ingresa un precio válido mayor a $0.00.'
  }
  if (!Number.isInteger(parsedMaxPerBuyer) || parsedMaxPerBuyer < 1) {
    liveErrors.max_per_buyer = 'El límite por comprador debe ser al menos 1.'
  }
  if (!lockInitialStock && (!Number.isInteger(parsedInitialStock) || parsedInitialStock < 1)) {
    liveErrors.initial_stock = 'El stock inicial debe ser un entero mayor o igual a 1.'
  }
  const isValid = Object.keys(liveErrors).length === 0
  const canSave = isValid && !uploading

  useEffect(() => {
    onStateChange({ dirty, canSave, uploading })
  }, [dirty, canSave, uploading, onStateChange])

  const shown = (key: FieldKey) =>
    ((attempted || touched[key]) && liveErrors[key]) || serverFieldErrors[key] || undefined
  const blur = (key: FieldKey) => () => setTouched((prev) => ({ ...prev, [key]: true }))

  function focusFirstInvalid() {
    const order: FieldKey[] = ['name', 'unit_price', 'initial_stock', 'max_per_buyer']
    const first = order.find((key) => liveErrors[key])
    if (!first) return
    const field = document.querySelector<HTMLElement>(`#${CSS.escape(formId)} [name="${first}"]`)
    field?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    field?.focus({ preventScroll: true })
  }

  function submit(addAnother: boolean) {
    if (isSubmitting || uploading) return
    if (!isValid) {
      setAttempted(true)
      focusFirstInvalid()
      return
    }
    const trimmedName = name.trim()
    const trimmedDescription = description.trim()
    const formattedPrice = numericPrice.toFixed(2)

    if (editingItem) {
      const updatePayload: PatchedSaleItemUpdateRequest = {
        name: trimmedName,
        description: trimmedDescription,
        unit_price: formattedPrice,
        max_per_buyer: parsedMaxPerBuyer,
        is_active: isActive,
        image_url: imageUrl,
        image_public_id: imagePublicId,
      }
      // En venta PUBLISHED nunca se envía initial_stock; solo en DRAFT.
      if (!isPublished) {
        updatePayload.initial_stock = parsedInitialStock
      }
      onUpdate(editingItem.id, updatePayload)
      return
    }

    onCreate(
      {
        name: trimmedName,
        description: trimmedDescription,
        unit_price: formattedPrice,
        initial_stock: parsedInitialStock,
        max_per_buyer: parsedMaxPerBuyer,
        is_active: isActive,
        image_url: imageUrl,
        image_public_id: imagePublicId,
      },
      addAnother ? { addAnother: true } : undefined,
    )
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // El botón del pie indica cuál acción se pidió ("Guardar" o "Guardar y agregar otro").
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLElement | null
    submit(submitter?.dataset.action === 'add-another')
  }

  return (
    <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-5">
      {Boolean(submitError) && (
        <p role="alert" className="flex items-start gap-2 rounded-2xl bg-feedback-error-bg px-4 py-3 text-sm font-medium text-feedback-error">
          <AlertCircleIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          {getErrorMessage(submitError)}
        </p>
      )}

      <PhotoPicker
        imageUrl={imageUrl}
        disabled={isSubmitting}
        onUploadingChange={setUploading}
        onUploaded={({ imageUrl: nextUrl, imagePublicId: nextId }) => {
          setImageUrl(nextUrl)
          setImagePublicId(nextId)
        }}
        onClear={() => {
          setImageUrl('')
          setImagePublicId('')
        }}
      />

      <TextField
        label="Nombre del producto"
        name="name"
        maxLength={120}
        placeholder="Ej. Brownie de cacao"
        autoComplete="off"
        autoCapitalize="sentences"
        spellCheck
        enterKeyHint="next"
        value={name}
        disabled={isSubmitting}
        onBlur={blur('name')}
        onValueChange={setName}
        error={shown('name')}
      />

      <TextAreaField
        label={
          <>
            Descripción <span className="font-normal text-ink-500">(opcional)</span>
          </>
        }
        name="description"
        maxLength={1000}
        minRows={3}
        maxRows={5}
        placeholder="Ingredientes, porción o presentación."
        autoComplete="off"
        autoCapitalize="sentences"
        spellCheck
        value={description}
        disabled={isSubmitting}
        onValueChange={setDescription}
        error={serverFieldErrors.description}
      />

      <PriceField
        label="Precio"
        name="unit_price"
        value={unitPrice}
        disabled={isSubmitting}
        onBlur={blur('unit_price')}
        onValueChange={setUnitPrice}
        error={shown('unit_price')}
      />

      <div className="grid grid-cols-1 gap-5 min-[380px]:grid-cols-2 min-[380px]:gap-3">
        {lockInitialStock ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink-900">Stock</span>
            <p className="flex min-h-[52px] items-start gap-2 rounded-2xl bg-canvas px-3 py-2.5 text-[13px] text-ink-700">
              <InfoIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
              Ajústalo con −1, +1 y +5 en la lista.
            </p>
          </div>
        ) : (
          <QuantityStepperField
            label="Stock inicial"
            name="initial_stock"
            value={initialStock}
            disabled={isSubmitting}
            onBlur={blur('initial_stock')}
            onValueChange={setInitialStock}
            error={shown('initial_stock')}
          />
        )}
        <QuantityStepperField
          label="Máx. por comprador"
          name="max_per_buyer"
          value={maxPerBuyer}
          disabled={isSubmitting}
          onBlur={blur('max_per_buyer')}
          onValueChange={setMaxPerBuyer}
          error={shown('max_per_buyer')}
        />
      </div>

      <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500">
        <span>
          <span className="block text-sm font-semibold text-ink-900">Visible para reservas</span>
          <span className="block text-[13px] text-ink-500">Si lo apagas, el producto queda oculto.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={isActive}
          disabled={isSubmitting}
          onChange={(event) => setIsActive(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="relative h-7 w-12 shrink-0 rounded-full bg-line-strong transition-colors duration-200 peer-checked:bg-brand-700 after:absolute after:top-0.5 after:left-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow-xs after:transition-transform after:duration-200 peer-checked:after:translate-x-5"
        />
      </label>

    </form>
  )
}

/** Hoja "Agregar producto" / "Editar producto": foto opcional, datos y botón fijo abajo. */
export function ProductSheet({
  open,
  saleStatus,
  editingItem,
  isSubmitting,
  submitError,
  onClose,
  onCreate,
  onUpdate,
  resetKey = 0,
}: ProductSheetProps) {
  const formId = useId()
  const [formState, setFormState] = useState<FormState>({ dirty: false, canSave: false, uploading: false })
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)
  const isEditing = Boolean(editingItem)

  const handleStateChange = useCallback((next: FormState) => {
    setFormState((prev) =>
      prev.dirty === next.dirty && prev.canSave === next.canSave && prev.uploading === next.uploading ? prev : next,
    )
  }, [])

  function requestClose() {
    if (isSubmitting) return
    if (formState.dirty) {
      setConfirmingDiscard(true)
      return
    }
    onClose()
  }

  function discard() {
    setConfirmingDiscard(false)
    setFormState({ dirty: false, canSave: false, uploading: false })
    onClose()
  }

  const { canSave, uploading } = formState

  const footer = confirmingDiscard ? (
    <div role="alertdialog" aria-label="Cambios sin guardar" className="card-enter space-y-2">
      <p className="text-center text-sm font-semibold text-ink-900">¿Salir sin guardar los cambios?</p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          autoFocus
          onClick={() => setConfirmingDiscard(false)}
          className="h-12 cursor-pointer rounded-2xl bg-canvas text-sm font-semibold text-ink-900 hover:bg-line"
        >
          Seguir editando
        </button>
        <button
          type="button"
          onClick={discard}
          className="h-12 cursor-pointer rounded-2xl bg-feedback-error text-sm font-semibold text-white hover:opacity-90"
        >
          Salir
        </button>
      </div>
    </div>
  ) : (
    <>
      {/* Con datos incompletos, tocar el botón marca y enfoca el primer campo pendiente. */}
      <button
        type="submit"
        form={formId}
        data-action="save"
        aria-disabled={!canSave || undefined}
        aria-busy={isSubmitting || undefined}
        disabled={isSubmitting}
        className={[
          'flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-base font-semibold transition duration-150',
          canSave || isSubmitting
            ? 'cursor-pointer bg-brand-700 text-white hover:bg-brand-900 active:scale-[0.98]'
            : 'cursor-not-allowed bg-line text-ink-500',
          isSubmitting ? 'cursor-wait' : '',
        ].join(' ')}
      >
        {isSubmitting ? (
          <>
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            Guardando...
          </>
        ) : uploading ? (
          'Esperando la foto…'
        ) : (
          'Guardar producto'
        )}
      </button>
      {!isEditing && (
        <button
          type="submit"
          form={formId}
          data-action="add-another"
          disabled={isSubmitting}
          className="mt-1 flex h-11 w-full cursor-pointer items-center justify-center rounded-2xl text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:text-ink-500"
        >
          Guardar y agregar otro
        </button>
      )}
    </>
  )

  return (
    <BottomSheet
      open={open}
      onClose={requestClose}
      dismissible={!isSubmitting}
      title={isEditing ? 'Editar producto' : 'Agregar producto'}
      footer={footer}
    >
      {open && (
        <ProductForm
          key={`${editingItem?.id ?? 'new-item'}-${resetKey}`}
          formId={formId}
          saleStatus={saleStatus}
          editingItem={editingItem}
          isSubmitting={isSubmitting}
          submitError={submitError}
          onCreate={onCreate}
          onUpdate={onUpdate}
          onStateChange={handleStateChange}
        />
      )}
    </BottomSheet>
  )
}
