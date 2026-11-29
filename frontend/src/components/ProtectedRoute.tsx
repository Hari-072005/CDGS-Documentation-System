/**
 * ProtectedRoute — wraps React Router's <Outlet>.
 * Redirects unauthenticated users to /login.
 * Shows a loading spinner while auth state is initialising.
 */
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'

export default function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuthStore()
  const location = useLocation()

  // If user arrives with OAuth callback parameters (?code=...&state=...),
  // forward them to the backend callback endpoint to complete authentication!
  const searchParams = new URLSearchParams(location.search)
  const code = searchParams.get('code')
  const state = searchParams.get('state')

  if (code && state) {
    const rawApiUrl = (import.meta as any).env?.VITE_API_URL as string | undefined
    const base = rawApiUrl ? rawApiUrl.replace(/\/+$/, '') : ''
    const callbackTarget = `${base}/api/v1/auth/github/callback${location.search}`
    window.location.replace(callbackTarget)
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div
            className="w-10 h-10 rounded-full border-2 border-brand-500 border-t-transparent animate-spin"
            role="status"
            aria-label="Authorizing"
          />
          <p className="text-slate-400 text-sm">Completing GitHub authentication…</p>
        </div>
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div
            className="w-10 h-10 rounded-full border-2 border-brand-500 border-t-transparent animate-spin"
            role="status"
            aria-label="Loading"
          />
          <p className="text-slate-400 text-sm">Checking authentication…</p>
        </div>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <Outlet />
}
