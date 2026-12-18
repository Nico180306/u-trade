import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type WheelEvent,
} from 'react'
import { AlertCircleIcon, MinusIcon, PlusIcon, XIcon } from '../../../../shared/components/icons'
import { useFocusTrap } from '../../../../shared/hooks/useFocusTrap'
import { processAvatar, type CropRect } from './processAvatar'
import { Spinner } from '../../../../shared/components/Spinner'

export interface AvatarCropperProps {
  file: File
  /** URL local de la imagen (URL.createObjectURL), creada y liberada por quien abre el editor. */
  src: string
  /** Elemento al que devolver el foco al cerrar el editor. */
  returnFocusRef?: RefObject<HTMLElement | null>
  onCancel: () => void
  onConfirm: (photo: Blob) => void
}

const MIN_ZOOM = 1
const MAX_ZOOM = 3

interface Offset {
  x: number
  y: number
}

/** Editor a pantalla completa: círculo fijo, arrastrar para mover, pellizcar o deslizar para acercar (1×–3×). */
export function AvatarCropper({ file, src, returnFocusRef, onCancel, onConfirm }: AvatarCropperProps) {
  // Lado del círculo: cabe en pantallas de 360 px con margen.
  const [stage] = useState(() => Math.min(window.innerWidth - 48, 320))
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 })
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinchStart = useRef<{ distance: number; zoom: number } | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useFocusTrap(dialogRef, {
    active: true,
    onEscape: () => {
      if (!processing) onCancel()
    },
    initialFocusRef: cancelRef,
    returnFocusRef,
  })

  // Escala base: la imagen cubre todo el círculo con zoom 1.
  const baseScale = natural ? stage / Math.min(natural.w, natural.h) : 1

  function clamp(next: Offset, nextZoom: number): Offset {
    if (!natural) return next
    const scale = baseScale * nextZoom
    const maxX = Math.max(0, (natural.w * scale - stage) / 2)
    const maxY = Math.max(0, (natural.h * scale - stage) / 2)
    return { x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) }
  }

  function applyZoom(nextZoom: number) {
    const value = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom))
    setZoom(value)
    setOffset((prev) => clamp(prev, value))
  }

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [])

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinchStart.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom }
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId)
    if (!previous) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (pointers.current.size >= 2 && pinchStart.current) {
      const [a, b] = [...pointers.current.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      applyZoom(pinchStart.current.zoom * (distance / pinchStart.current.distance))
      return
    }
    const dx = event.clientX - previous.x
    const dy = event.clientY - previous.y
    setOffset((prev) => clamp({ x: prev.x + dx, y: prev.y + dy }, zoom))
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinchStart.current = null
  }

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    applyZoom(zoom - event.deltaY * 0.002)
  }

  function handleStageKey(event: KeyboardEvent<HTMLDivElement>) {
    const step = 12
    const moves: Record<string, Offset> = {
      ArrowLeft: { x: step, y: 0 },
      ArrowRight: { x: -step, y: 0 },
      ArrowUp: { x: 0, y: step },
      ArrowDown: { x: 0, y: -step },
    }
    if (moves[event.key]) {
      event.preventDefault()
      const move = moves[event.key]
      setOffset((prev) => clamp({ x: prev.x + move.x, y: prev.y + move.y }, zoom))
    } else if (event.key === '+' || event.key === '=') {
      applyZoom(zoom + 0.1)
    } else if (event.key === '-') {
      applyZoom(zoom - 0.1)
    }
  }

  async function handleConfirm() {
    if (!natural || processing) return
    // El centro del círculo, llevado a píxeles de la imagen original.
    const scale = baseScale * zoom
    const size = stage / scale
    const crop: CropRect = {
      x: natural.w / 2 - offset.x / scale - size / 2,
      y: natural.h / 2 - offset.y / scale - size / 2,
      size,
    }
    setProcessing(true)
    setError(null)
    try {
      onConfirm(await processAvatar(file, crop))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos procesar la imagen.')
      setProcessing(false)
    }
  }

  const scale = baseScale * zoom

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-cropper-title"
      tabIndex={-1}
      className="sheet-backdrop-in fixed inset-0 z-[60] m-0 flex flex-col bg-scrim pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-white outline-none"
    >
      <div className="relative px-14 pt-2 text-center">
        <h2 id="avatar-cropper-title" className="font-display text-xl font-bold">
          Ajusta tu foto
        </h2>
        <p className="mt-1 text-sm text-white/75">Arrastra para mover · pellizca para acercar</p>
        <button
          type="button"
          onClick={onCancel}
          disabled={processing}
          aria-label="Cerrar editor de foto"
          className="absolute top-1 right-3 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <XIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="flex flex-1 items-center justify-center">
        <div
          role={loadError ? undefined : 'application'}
          tabIndex={loadError ? -1 : 0}
          aria-label={loadError ? undefined : 'Área de recorte. Usa las flechas para mover y + o − para acercar.'}
          onPointerDown={loadError ? undefined : handlePointerDown}
          onPointerMove={loadError ? undefined : handlePointerMove}
          onPointerUp={loadError ? undefined : handlePointerUp}
          onPointerCancel={loadError ? undefined : handlePointerUp}
          onWheel={loadError ? undefined : handleWheel}
          onKeyDown={loadError ? undefined : handleStageKey}
          style={{ width: stage, height: stage }}
          className="relative touch-none overflow-hidden rounded-3xl bg-black outline-none select-none focus-visible:ring-2 focus-visible:ring-brand-mint"
        >
          {loadError ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
              <AlertCircleIcon aria-hidden="true" className="h-10 w-10 text-red-200" />
              <p className="text-sm font-semibold text-white">No pudimos abrir esta imagen</p>
              <p className="text-xs leading-relaxed text-white/80">
                El archivo parece estar dañado o no es una imagen válida. Cierra y elige otra foto en JPG, PNG o WebP.
              </p>
            </div>
          ) : (
            <>
              <img
                src={src}
                alt=""
                draggable={false}
                onLoad={(event) => {
                  const { naturalWidth, naturalHeight } = event.currentTarget
                  if (naturalWidth > 0 && naturalHeight > 0) {
                    setLoadError(false)
                    setError(null)
                    setNatural({ w: naturalWidth, h: naturalHeight })
                  } else {
                    setLoadError(true)
                    setNatural(null)
                    setError('No pudimos leer esta imagen. El archivo puede estar dañado; elige otra foto.')
                  }
                }}
                onError={() => {
                  setLoadError(true)
                  setNatural(null)
                  setError('No pudimos abrir esta imagen. El archivo puede estar dañado; elige otra foto.')
                }}
                style={
                  natural
                    ? {
                        width: natural.w * scale,
                        height: natural.h * scale,
                        maxWidth: 'none',
                        transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                      }
                    : { opacity: 0 }
                }
                className="pointer-events-none absolute top-1/2 left-1/2"
              />
              {/* Máscara: fuera del círculo se oscurece. */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white/90"
                style={{ boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)' }}
              />
            </>
          )}
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-sm items-center gap-3 px-5">
        <button
          type="button"
          aria-label="Alejar"
          disabled={!natural || processing}
          onClick={() => applyZoom(zoom - 0.25)}
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <MinusIcon aria-hidden="true" className="h-4 w-4" />
        </button>
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          disabled={!natural || processing}
          aria-label="Zoom"
          aria-valuetext={`${zoom.toFixed(1)} aumentos`}
          onChange={(event) => applyZoom(Number(event.target.value))}
          className="h-11 min-w-0 flex-1 cursor-pointer accent-brand-mint disabled:cursor-not-allowed disabled:opacity-40"
        />
        <button
          type="button"
          aria-label="Acercar"
          disabled={!natural || processing}
          onClick={() => applyZoom(zoom + 0.25)}
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <PlusIcon aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      <p role={error ? 'alert' : undefined} aria-live="polite" className="mt-2 min-h-5 px-5 text-center text-sm font-medium text-red-200">
        {error}
      </p>

      <div className="mx-auto mt-2 grid w-full max-w-sm grid-cols-2 gap-3 px-5">
        <button
          ref={cancelRef}
          type="button"
          onClick={onCancel}
          disabled={processing}
          className="h-[52px] cursor-pointer rounded-2xl text-base font-semibold text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => void handleConfirm()}
          disabled={!natural || processing}
          aria-busy={processing || undefined}
          className={[
            'flex h-[52px] cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-solid text-base font-semibold text-white hover:bg-brand-solid-hover disabled:opacity-60',
            processing ? 'disabled:cursor-wait' : 'disabled:cursor-not-allowed',
          ].join(' ')}
        >
          {processing && (
            <Spinner size="sm" label={null} />
          )}
          {processing ? 'Preparando...' : 'Usar foto'}
        </button>
      </div>
    </div>
  )
}
