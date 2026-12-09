import { useEffect } from 'react'

const APP_NAME = 'U-Trade'

export function usePageTitle(title?: string | null) {
  useEffect(() => {
    const trimmed = title?.trim()
    document.title = trimmed ? `${trimmed} · ${APP_NAME}` : APP_NAME
  }, [title])
}
