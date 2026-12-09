import { AppProviders } from './app/providers'
import { AppRouter } from './app/router'
import { SplashOverlay } from './app/SplashOverlay'

function App() {
  return (
    <AppProviders>
      <AppRouter />
      <SplashOverlay />
    </AppProviders>
  )
}

export default App
