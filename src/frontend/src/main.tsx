import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'sonner'
import { DooTaskProvider, useDooTask } from '@/lib/dootask'
import { LocaleProvider } from '@/lib/i18n'
import { FormsWorkspacePage } from '@/pages/FormsWorkspacePage'
import { PublicFormFillPage } from '@/pages/PublicFormFillPage'
import '@/styles.css'

type ResolvedRoute =
  | { kind: 'workbench' }
  | { kind: 'public-form'; token: string }

function resolveRoute(pathname: string): ResolvedRoute {
  const match = pathname.match(/(?:^|\/apps\/forms)\/f\/([^/?#]+)/)
  if (match?.[1]) {
    return {
      kind: 'public-form',
      token: decodeURIComponent(match[1]),
    }
  }
  return { kind: 'workbench' }
}

function AppToaster() {
  const { theme } = useDooTask()
  return (
    <Toaster
      position="bottom-center"
      theme={theme}
      richColors
      toastOptions={{
        style: {
          marginBottom: 'var(--safe-area-bottom)',
        },
      }}
    />
  )
}

function RootApp() {
  const route = resolveRoute(window.location.pathname)
  const isPublicPage = route.kind === 'public-form'

  return (
    <LocaleProvider>
      <DooTaskProvider skipHost={isPublicPage}>
        {route.kind === 'public-form' ? (
          <PublicFormFillPage token={route.token} />
        ) : (
          <FormsWorkspacePage />
        )}
        <AppToaster />
      </DooTaskProvider>
    </LocaleProvider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootApp />
  </StrictMode>,
)
