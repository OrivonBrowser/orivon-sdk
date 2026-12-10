import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashRouter, RouterProvider } from 'react-router'
import App from './App.tsx'

// Routes live after the # (/#/inbox/42), so a route opens the same way in Orivon, on a static host and through a gateway
const router = createHashRouter([
  { path: '/', element: <App /> },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
