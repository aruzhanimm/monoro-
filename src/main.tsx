import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/nunito/wght.css'
import './styles/index.css'
import { I18nProvider } from './i18n'
import { AuthProvider } from './lib/auth'
import { A11yProvider } from './lib/a11y'
import { RealtimeProvider } from './lib/realtime'
import { ToastProvider } from './components/ui'
import { registerSW } from './lib/push'
import App from './App'

const qc = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15_000, retry: (n, e: any) => e?.status !== 401 && e?.status !== 403 && e?.status !== 404 && n < 2, refetchOnWindowFocus: true },
  },
})

registerSW()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <BrowserRouter>
          <AuthProvider>
            <A11yProvider>
              <RealtimeProvider>
                <ToastProvider>
                  <App />
                </ToastProvider>
              </RealtimeProvider>
            </A11yProvider>
          </AuthProvider>
        </BrowserRouter>
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
)
