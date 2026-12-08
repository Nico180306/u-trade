import { AppProviders } from './app/providers'
import { AppRouter } from './app/router'
import { ErrorBoundary } from './shared/components'

function App() {
  return (
    <ErrorBoundary>
      <AppProviders>
        <AppRouter />
      </AppProviders>
    </ErrorBoundary>
  )
}

export default App
