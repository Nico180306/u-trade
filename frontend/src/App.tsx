import { AppProviders } from './app/providers'
import { AppRouter } from './app/router'
import { SplashOverlay } from './app/SplashOverlay'
import { ErrorBoundary } from './shared/components'

function App() {
  return (
    <ErrorBoundary>
      <AppProviders>
        <AppRouter />
        <SplashOverlay />
      </AppProviders>
    </ErrorBoundary>
  )
}

export default App
