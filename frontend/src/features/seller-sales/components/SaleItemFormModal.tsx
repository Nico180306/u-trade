import { useState, type FormEvent } from 'react'
import {
  Alert,
  Button,
  CloudinaryImageUploader,
  Input,
  Modal,
  Textarea,
} from '../../../shared/components'
import { getErrorMessage, getFieldErrors } from '../../../shared/utils/errorMessages'
import type {
  PatchedSaleItemUpdateRequest,
  SaleItem,
  SaleItemCreateRequest,
  SaleStatus,
} from '../api'

export interface SaleItemFormModalProps {
  open: boolean
  saleStatus: SaleStatus
  editingItem?: SaleItem | null
  isSubmitting: boolean
  submitError: unknown
  onClose: () => void
  onCreate: (payload: SaleItemCreateRequest) => void
  onUpdate: (itemId: string, payload: PatchedSaleItemUpdateRequest) => void
}

function ItemFormContent({
  saleStatus,
  editingItem,
  isSubmitting,
  submitError,
  onClose,
  onCreate,
  onUpdate,
}: Omit<SaleItemFormModalProps, 'open'>) {
  const isEditing = Boolean(editingItem)
  const isPublished = saleStatus === 'PUBLISHED'
  const lockInitialStock = isEditing && isPublished

  const [name, setName] = useState(editingItem?.name ?? '')
  const [description, setDescription] = useState(editingItem?.description ?? '')
  const [unitPrice, setUnitPrice] = useState(editingItem?.unit_price ?? '')
  const [initialStock, setInitialStock] = useState(
    editingItem ? String(editingItem.initial_stock) : '10',
  )
  const [maxPerBuyer, setMaxPerBuyer] = useState(
    editingItem ? String(editingItem.max_per_buyer) : '5',
  )
  const [imageUrl, setImageUrl] = useState(editingItem?.image_url ?? '')
  const [imagePublicId, setImagePublicId] = useState(editingItem?.image_public_id ?? '')
  const [isActive, setIsActive] = useState(editingItem?.is_active ?? true)
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({})

  const serverFieldErrors = getFieldErrors(submitError)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedName = name.trim()
    const trimmedDescription = description.trim()
    const normalizedPrice = unitPrice.trim().replace(',', '.')
    const numericPrice = Number(normalizedPrice)
    const parsedMaxPerBuyer = Number.parseInt(maxPerBuyer, 10)
    const parsedInitialStock = Number.parseInt(initialStock, 10)

    const nextErrors: Record<string, string> = {}
    if (!trimmedName) {
      nextErrors.name = 'Ingresa el nombre del producto.'
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      nextErrors.unit_price = 'Ingresa un precio válido mayor a $0.00.'
    }
    if (!Number.isInteger(parsedMaxPerBuyer) || parsedMaxPerBuyer < 1) {
      nextErrors.max_per_buyer = 'El límite por comprador debe ser al menos 1.'
    }
    if (!lockInitialStock && (!Number.isInteger(parsedInitialStock) || parsedInitialStock < 1)) {
      nextErrors.initial_stock = 'El stock inicial debe ser un entero mayor o igual a 1.'
    }

    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }

    setClientErrors({})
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

    onCreate({
      name: trimmedName,
      description: trimmedDescription,
      unit_price: formattedPrice,
      initial_stock: parsedInitialStock,
      max_per_buyer: parsedMaxPerBuyer,
      is_active: isActive,
      image_url: imageUrl,
      image_public_id: imagePublicId,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {Boolean(submitError) && (
        <Alert variant="error">{getErrorMessage(submitError)}</Alert>
      )}

      <CloudinaryImageUploader
        purpose="sales"
        currentImageUrl={imageUrl || null}
        disabled={isSubmitting}
        onUploaded={({ imageUrl: nextUrl, imagePublicId: nextId }) => {
          setImageUrl(nextUrl)
          setImagePublicId(nextId)
        }}
        onClear={() => {
          setImageUrl('')
          setImagePublicId('')
        }}
      />

      <Input
        label="Nombre del producto"
        name="item_name"
        maxLength={120}
        placeholder="Ej. Brownie de cacao"
        value={name}
        disabled={isSubmitting}
        onChange={(event) => {
          setName(event.target.value)
          if (clientErrors.name) setClientErrors((prev) => ({ ...prev, name: '' }))
        }}
        error={clientErrors.name || serverFieldErrors.name}
        required
      />

      <Textarea
        label="Descripción breve (opcional)"
        name="item_description"
        maxLength={1000}
        rows={2}
        placeholder="Ingredientes, porción o presentación."
        value={description}
        disabled={isSubmitting}
        onChange={(event) => setDescription(event.target.value)}
        error={clientErrors.description || serverFieldErrors.description}
      />

      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Precio (USD)"
          name="unit_price"
          type="number"
          step="0.01"
          min="0.01"
          inputMode="decimal"
          placeholder="2.50"
          value={unitPrice}
          disabled={isSubmitting}
          onChange={(event) => {
            setUnitPrice(event.target.value)
            if (clientErrors.unit_price) {
              setClientErrors((prev) => ({ ...prev, unit_price: '' }))
            }
          }}
          error={clientErrors.unit_price || serverFieldErrors.unit_price}
          required
        />

        <Input
          label="Máx. por comprador"
          name="max_per_buyer"
          type="number"
          min="1"
          inputMode="numeric"
          value={maxPerBuyer}
          disabled={isSubmitting}
          onChange={(event) => {
            setMaxPerBuyer(event.target.value)
            if (clientErrors.max_per_buyer) {
              setClientErrors((prev) => ({ ...prev, max_per_buyer: '' }))
            }
          }}
          error={clientErrors.max_per_buyer || serverFieldErrors.max_per_buyer}
          required
        />
      </div>

      {lockInitialStock ? (
        <Alert variant="info" className="text-xs">
          Esta venta ya está publicada: el stock no se sobrescribe aquí; usa los controles{' '}
          <strong>−1</strong>, <strong>+1</strong> y <strong>+5</strong> en la tarjeta del
          producto.
        </Alert>
      ) : (
        <Input
          label="Stock inicial"
          name="initial_stock"
          type="number"
          min="1"
          inputMode="numeric"
          value={initialStock}
          disabled={isSubmitting}
          onChange={(event) => {
            setInitialStock(event.target.value)
            if (clientErrors.initial_stock) {
              setClientErrors((prev) => ({ ...prev, initial_stock: '' }))
            }
          }}
          error={clientErrors.initial_stock || serverFieldErrors.initial_stock}
          required
        />
      )}

      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2 text-sm font-medium text-ink-900">
        <input
          type="checkbox"
          checked={isActive}
          disabled={isSubmitting}
          onChange={(event) => setIsActive(event.target.checked)}
          className="h-4 w-4 accent-brand-700"
        />
        <span>Producto activo y visible para reservas</span>
      </label>

      <div className="flex flex-col gap-2 pt-1 sm:flex-row">
        <Button type="button" variant="secondary" fullWidth disabled={isSubmitting} onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" fullWidth loading={isSubmitting}>
          {isEditing ? 'Guardar producto' : 'Agregar producto'}
        </Button>
      </div>
    </form>
  )
}

export function SaleItemFormModal({
  open,
  saleStatus,
  editingItem,
  isSubmitting,
  submitError,
  onClose,
  onCreate,
  onUpdate,
}: SaleItemFormModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingItem ? 'Editar producto' : 'Agregar producto'}
      description="Completa los detalles del producto. La foto es opcional y admite JPG, PNG o WebP hasta 3 MB."
    >
      <ItemFormContent
        key={editingItem?.id ?? 'new-item'}
        saleStatus={saleStatus}
        editingItem={editingItem}
        isSubmitting={isSubmitting}
        submitError={submitError}
        onClose={onClose}
        onCreate={onCreate}
        onUpdate={onUpdate}
      />
    </Modal>
  )
}
