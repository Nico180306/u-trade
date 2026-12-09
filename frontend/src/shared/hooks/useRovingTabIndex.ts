import { useCallback, useRef, type KeyboardEvent } from 'react'

/**
 * Maneja navegación por teclado WAI-ARIA Tabs (ArrowLeft, ArrowRight, Home, End)
 * con roving tabindex y foco sincronizado en la pestaña activada.
 */
export function useRovingTabs<T extends string>(
  tabs: readonly T[],
  activeTab: T,
  onSelect: (tab: T) => void,
) {
  const tabRefs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({})

  const setTabRef = useCallback(
    (tab: T) => (node: HTMLButtonElement | null) => {
      tabRefs.current[tab] = node
    },
    [],
  )

  const handleTabKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>) => {
      const currentIndex = tabs.indexOf(activeTab)
      if (currentIndex === -1 || tabs.length === 0) {
        return
      }

      let nextIndex: number
      switch (event.key) {
        case 'ArrowRight':
          nextIndex = (currentIndex + 1) % tabs.length
          break
        case 'ArrowLeft':
          nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
          break
        case 'Home':
          nextIndex = 0
          break
        case 'End':
          nextIndex = tabs.length - 1
          break
        default:
          return
      }

      event.preventDefault()
      const nextTab = tabs[nextIndex]
      onSelect(nextTab)
      tabRefs.current[nextTab]?.focus()
    },
    [tabs, activeTab, onSelect],
  )

  return { setTabRef, handleTabKeyDown }
}
