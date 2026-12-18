import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { fetchCsrfCookie } from '../api/client'
import { AUTH_QUERY_KEYS } from '../features/auth/hooks'
import { ThemeProvider } from '../shared/theme'

export interface AppProvidersProps {
  children: ReactNode
}

export function AppProviders({ children }: AppProvidersProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  )

  useEffect(() => {
    const controller = new AbortController()
    void fetchCsrfCookie(controller.signal).catch(() => {
      // Silencioso en bootstrap inicial; las pantallas de diagnóstico o mutaciones informan si el API no responde.
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    function handleOnline() {
      void fetchCsrfCookie().catch(() => undefined)
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEYS.me })
      void queryClient.invalidateQueries({ queryKey: ['reservations'] })
    }

    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [queryClient])

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ThemeProvider>
  )
}
