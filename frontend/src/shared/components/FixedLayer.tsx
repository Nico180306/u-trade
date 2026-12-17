import { createContext, useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * Capa para elementos `position: fixed` de las páginas (barras de acción, FAB).
 *
 * Por qué: la transición de página aplica `transform` a su contenedor, y un ancestro con transform
 * convierte `fixed` en relativo a él, así que las barras se desplazaban durante la animación.
 * La capa vive dentro de <main>, justo después del contenido animado: el orden de lectura y de
 * Tab sigue siendo "contenido → barra → navegación inferior", como antes.
 */

type LayerState = { element: HTMLElement | null }

const FixedLayerContext = createContext<LayerState | null>(null)
const SetFixedLayerContext = createContext<((element: HTMLElement | null) => void) | null>(null)

export function FixedLayerProvider({ children }: { children: ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null)
  return (
    <SetFixedLayerContext.Provider value={setElement}>
      <FixedLayerContext.Provider value={{ element }}>{children}</FixedLayerContext.Provider>
    </SetFixedLayerContext.Provider>
  )
}

/** Punto de montaje de la capa (uno solo, en el layout). */
export function FixedLayerTarget() {
  const setElement = useContext(SetFixedLayerContext)
  return <div ref={setElement ?? undefined} />
}

/** Renderiza a sus hijos en la capa fija. Sin proveedor (p. ej. fuera del layout), se queda en su sitio. */
export function FixedPortal({ children }: { children: ReactNode }) {
  const layer = useContext(FixedLayerContext)
  if (!layer) return <>{children}</>
  // La capa se monta en el mismo commit; el re-render ocurre antes de pintar.
  if (!layer.element) return null
  return createPortal(children, layer.element)
}
