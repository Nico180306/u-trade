import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface FadeScrollRowProps {
  label: string
  children: ReactNode
  /** Color del degradado: debe coincidir con el fondo detrás de la fila. */
  fadeFromClassName?: string
}

/** Fila con scroll horizontal, sin barra visible y con degradados de 24 px que indican que se puede deslizar. */
export function FadeScrollRow({ label, children, fadeFromClassName = 'from-canvas' }: FadeScrollRowProps) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: true })

  function updateEdges() {
    const row = rowRef.current
    if (!row) return
    const start = row.scrollLeft <= 2
    const end = row.scrollLeft + row.clientWidth >= row.scrollWidth - 2
    setEdges((previous) => (previous.start === start && previous.end === end ? previous : { start, end }))
  }

  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    const observer = new ResizeObserver(() => updateEdges())
    observer.observe(row)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="relative -mx-4">
      <div
        ref={rowRef}
        role="group"
        aria-label={label}
        onScroll={updateEdges}
        className="flex gap-2 overflow-x-auto px-4 py-1 pr-10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 w-6 bg-linear-to-r ${fadeFromClassName} to-transparent transition-opacity duration-200 ${edges.start ? 'opacity-0' : 'opacity-100'}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-0 w-6 bg-linear-to-l ${fadeFromClassName} to-transparent transition-opacity duration-200 ${edges.end ? 'opacity-0' : 'opacity-100'}`}
      />
    </div>
  )
}
