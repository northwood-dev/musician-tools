import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthProvider'
import { ToastProvider } from './contexts/ToastProvider'
import { router } from './router'
import './index.css'
import { PROVIDER_FUTURE } from './routerFuture'

// Story 18.1 — data-router. AuthProvider stays ABOVE the router so useAuth() is
// available in every route element (auth is a client context, not a route loader).
// v7_startTransition is a render-level future flag (was on <BrowserRouter>).
//
// Story 24.2 / #352 — ToastProvider (the app's one toast system) sits above the router for the
// same structural reason: a bulk action abandoned by navigating away must still be able to
// report what it actually wrote. Below the router it would unmount with the page and the recap
// would vanish with it.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <ToastProvider>
        <RouterProvider router={router} future={PROVIDER_FUTURE} />
      </ToastProvider>
    </AuthProvider>
  </StrictMode>,
)
