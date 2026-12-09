import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

const activeTrapStack: HTMLElement[] = []

let lastFocusedOutsideDialog: HTMLElement | null = null
let globalFocusTrackerInstalled = false

function installGlobalFocusTracker() {
  if (globalFocusTrackerInstalled || typeof document === 'undefined') {
    return
  }
  globalFocusTrackerInstalled = true
  document.addEventListener(
    'focusin',
    (event) => {
      const target = event.target
      if (target instanceof HTMLElement && !target.closest('[role="dialog"][aria-modal="true"]')) {
        lastFocusedOutsideDialog = target
      }
    },
    true,
  )
}

function isElementVisible(element: HTMLElement): boolean {
  if (element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true') {
    return false
  }
  if (element.closest('[hidden], [inert], [aria-hidden="true"]')) {
    return false
  }
  const style = window.getComputedStyle(element)
  if (style.display === 'none' || style.visibility === 'hidden') {
    return false
  }
  return element.getClientRects().length > 0
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
  return candidates.filter((el) => isElementVisible(el))
}

export interface UseFocusTrapOptions {
  active: boolean
  onEscape?: () => void
  initialFocusRef?: RefObject<HTMLElement | null>
  returnFocusRef?: RefObject<HTMLElement | null>
}

export function useFocusTrap<T extends HTMLElement = HTMLDivElement>(
  containerRef: RefObject<T | null>,
  { active, onEscape, initialFocusRef, returnFocusRef }: UseFocusTrapOptions,
) {
  const onEscapeRef = useRef(onEscape)

  useEffect(() => {
    installGlobalFocusTracker()
  }, [])

  useEffect(() => {
    onEscapeRef.current = onEscape
  }, [onEscape])

  useEffect(() => {
    if (!active) {
      return
    }

    const containerNode = containerRef.current
    if (!containerNode) {
      return
    }
    const container: HTMLElement = containerNode

    installGlobalFocusTracker()

    const currentActive = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previouslyFocused =
      returnFocusRef?.current ??
      (currentActive && currentActive !== document.body && !container.contains(currentActive)
        ? currentActive
        : lastFocusedOutsideDialog)

    activeTrapStack.push(container)

    const isTopTrap = () => activeTrapStack[activeTrapStack.length - 1] === container

    // Move initial focus inside the dialog if not already focused inside (e.g. via autoFocus)
    if (!currentActive || !container.contains(currentActive)) {
      const explicitTarget =
        initialFocusRef?.current ??
        container.querySelector<HTMLElement>('[data-autofocus], [autofocus]')
      const focusables = getFocusableElements(container)
      const target =
        explicitTarget && isElementVisible(explicitTarget)
          ? explicitTarget
          : (focusables[0] ?? container)
      target.focus({ preventScroll: true })
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (!isTopTrap()) {
        return
      }

      if (event.key === 'Escape') {
        if (onEscapeRef.current) {
          event.preventDefault()
          onEscapeRef.current()
        }
        return
      }

      if (event.key !== 'Tab') {
        return
      }

      const focusables = getFocusableElements(container)
      if (focusables.length === 0) {
        event.preventDefault()
        container.focus({ preventScroll: true })
        return
      }

      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : null

      if (!activeElement || !container.contains(activeElement)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
        return
      }

      if (event.shiftKey) {
        if (activeElement === first || activeElement === container) {
          event.preventDefault()
          last.focus()
        }
      } else if (activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    function handleFocusIn(event: FocusEvent) {
      if (!isTopTrap()) {
        return
      }
      const target = event.target
      if (target instanceof Node && !container.contains(target)) {
        const focusables = getFocusableElements(container)
        ;(focusables[0] ?? container).focus({ preventScroll: true })
      }
    }

    document.addEventListener('keydown', handleKeyDown, true)
    document.addEventListener('focusin', handleFocusIn, true)

    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      document.removeEventListener('focusin', handleFocusIn, true)

      const stackIndex = activeTrapStack.lastIndexOf(container)
      if (stackIndex !== -1) {
        activeTrapStack.splice(stackIndex, 1)
      }

      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true })
      }
    }
  }, [active, containerRef, initialFocusRef, returnFocusRef])
}
