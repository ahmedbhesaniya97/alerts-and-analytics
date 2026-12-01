import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App'
import { AlertsProvider } from './lib/alertsStore'
import { StoreProvider } from './lib/store'
import { VersionProvider } from './lib/version'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <VersionProvider>
      <StoreProvider>
        <AlertsProvider>
          <App />
        </AlertsProvider>
      </StoreProvider>
      </VersionProvider>
    </HashRouter>
  </StrictMode>,
)
