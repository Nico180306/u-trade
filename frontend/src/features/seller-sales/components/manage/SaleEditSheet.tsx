import { useCallback, useId, useState } from 'react'
import { BottomSheet } from '../../../../shared/components'
import type { Sale, SaleCreateRequest } from '../../api'
import { SaleForm } from '../SaleForm'

export interface SaleEditSheetProps {
  open: boolean
  sale: Sale
  isSubmitting: boolean
  submitError: unknown
  onClose: () => void
  onSubmit: (payload: SaleCreateRequest) => void
}

/** Hoja con el formulario completo (Qué vendes, Dónde, Cuándo, Cómo te pagan) y "Guardar cambios" fijo abajo. */
export function SaleEditSheet({ open, sale, isSubmitting, submitError, onClose, onSubmit }: SaleEditSheetProps) {
  const formId = useId()
  const [formState, setFormState] = useState({ canSubmit: false, dirty: false })
  const handleStateChange = useCallback((next: { canSubmit: boolean; dirty: boolean }) => {
    setFormState((prev) => (prev.canSubmit === next.canSubmit && prev.dirty === next.dirty ? prev : next))
  }, [])
  const { canSubmit, dirty } = formState

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      dismissible={!isSubmitting}
      title="Datos de la venta"
      footer={
        <>
          <button
            type="submit"
            form={formId}
            aria-disabled={!canSubmit || undefined}
            aria-busy={isSubmitting || undefined}
            disabled={isSubmitting}
            onClick={(event) => {
              // Sin cambios no hay nada que guardar; con cambios inválidos, el formulario marca el primer error.
              if (!dirty) event.preventDefault()
            }}
            className={[
              'flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-base font-semibold transition duration-150',
              canSubmit || isSubmitting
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
            ) : (
              'Guardar cambios'
            )}
          </button>
          {!dirty && <p className="mt-1.5 text-center text-xs text-ink-500">Haz un cambio para poder guardar.</p>}
        </>
      }
    >
      {/* Se monta al abrir: cada apertura parte de los datos guardados. */}
      {open && (
        <SaleForm
          key={`${sale.id}-${sale.updated_at}`}
          variant="sheet"
          formId={formId}
          onSheetStateChange={handleStateChange}
          initialSale={sale}
          submitLabel="Guardar cambios"
          isSubmitting={isSubmitting}
          submitError={submitError}
          onSubmit={onSubmit}
        />
      )}
    </BottomSheet>
  )
}
