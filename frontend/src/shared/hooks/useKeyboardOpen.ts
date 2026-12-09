import { useEffect, useState } from 'react'

const EDITABLE_SELECTOR = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable="true"]'

/**
 * true mientras el teclado del celular está abierto (hay un campo de texto enfocado en un
 * dispositivo táctil, o la ventana visible se achicó mucho). En computadora siempre es false.
 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches ?? false
    if (!isTouch) return

    const viewport = window.visualViewport
    let editableFocused = false

    function update() {
      const shrunk = viewport ? window.innerHeight - viewport.height > 150 : false
      setOpen(editableFocused || shrunk)
    }
    function handleFocusIn(event: FocusEvent) {
      editableFocused = event.target instanceof Element && event.target.matches(EDITABLE_SELECTOR)
      update()
    }
    function handleFocusOut() {
      editableFocused = false
      // Esperar un momento: al pasar de un campo a otro llega focusout y luego focusin.
      window.setTimeout(update, 80)
    }

    document.addEventListener('focusin', handleFocusIn)
    document.addEventListener('focusout', handleFocusOut)
    viewport?.addEventListener('resize', update)
    return () => {
      document.removeEventListener('focusin', handleFocusIn)
      document.removeEventListener('focusout', handleFocusOut)
      viewport?.removeEventListener('resize', update)
    }
  }, [])

  return open
}
