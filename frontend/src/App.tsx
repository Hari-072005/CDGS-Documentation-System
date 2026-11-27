import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { useAuth } from './hooks/useAuth'
import BaseLayout from './components/layout/BaseLayout'
import ProtectedRoute from './components/ProtectedRoute'
import SessionManager from './components/SessionManager'

// Route-based code splitting for optimal First Contentful Paint and payload size
const LandingPage = lazy(() => import('./pages/LandingPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const RepositoriesPage = lazy(() => import('./pages/RepositoriesPage'))
const RepositoryDetailPage = lazy(() => import('./pages/RepositoryDetailPage'))
const ProfilePage = lazy(() => import('./pages/ProfilePage'))
const DiagramsPage = lazy(() => import('./pages/DiagramsPage'))

function RouteLoadingFallback() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div className="w-7 h-7 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" aria-label="Loading page" />
    </div>
  )
}

/**
 * AuthInitialiser — calls useAuth once at the app root to populate the store.
 * Rendered as a child so it's inside BrowserRouter context.
 */
function AuthInitialiser() {
  useAuth()
  return null
}

/**
 * Root application component.
 * Route tree with lazy-loaded chunk boundaries:
 *   /           → LandingPage (public)
 *   /login      → LoginPage (redirects if authed)
 *   /dashboard  → DashboardPage (protected)
 *   /repositories        → RepositoriesPage (protected)
 *   /repositories/:id    → RepositoryDetailPage (protected)
 *   /profile    → ProfilePage (protected)
 */
export default function App() {
  return (
    <BrowserRouter>
      {/* Initialise auth state from cookie on every page load */}
      <AuthInitialiser />

      {/* Global session inactivity and sliding timeout manager */}
      <SessionManager />

      {/* Global toast notifications */}
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: '#11131b',
            color: '#f1f5f9',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: '10px',
            fontSize: '13px',
            boxShadow: '0 10px 30px -4px rgba(0, 0, 0, 0.65)',
          },
          success: {
            iconTheme: { primary: '#10b981', secondary: '#11131b' },
          },
          error: {
            iconTheme: { primary: '#f43f5e', secondary: '#11131b' },
          },
        }}
      />

      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          {/* Public layout */}
          <Route element={<BaseLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
          </Route>

          {/* Protected layout — redirects to /login if unauthenticated */}
          <Route element={<BaseLayout />}>
            <Route element={<ProtectedRoute />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/diagrams" element={<DiagramsPage />} />
              <Route path="/repositories" element={<RepositoriesPage />} />
              <Route path="/repositories/:id" element={<RepositoryDetailPage />} />
              <Route path="/profile" element={<ProfilePage />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
