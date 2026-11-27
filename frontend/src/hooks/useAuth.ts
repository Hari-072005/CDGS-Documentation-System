import { useEffect } from 'react'
import { api } from '../lib/api'
import { useAuthStore, type AuthUser, type SessionInfo } from '../store/authStore'

interface MeResponse {
  success: boolean
  data: {
    user: AuthUser
    session?: SessionInfo | null
  }
}

let meRequestPromise: Promise<MeResponse | null> | null = null

/**
 * Fetches the current user and active session with in-flight request deduplication.
 */
export async function fetchCurrentUser(force = false): Promise<MeResponse | null> {
  const store = useAuthStore.getState()

  // Return existing authenticated user if not forced
  if (!force && store.user && store.isAuthenticated) {
    return { success: true, data: { user: store.user, session: store.session } }
  }

  // Reuse active in-flight request if one exists
  if (meRequestPromise) {
    return meRequestPromise
  }

  store.setLoading(true)
  meRequestPromise = api
    .get<MeResponse>('/auth/me')
    .then((res) => {
      store.setUser(res.data.data.user, res.data.data.session || null)
      return res.data
    })
    .catch(() => {
      store.clearUser()
      return null
    })
    .finally(() => {
      meRequestPromise = null
    })

  return meRequestPromise
}

/**
 * Hook that fetches the current user from GET /api/v1/auth/me on mount with deduplication.
 * Populates the auth store. Call this once near the app root.
 */
export function useAuth() {
  const { user, session, isLoading, isAuthenticated } = useAuthStore()

  useEffect(() => {
    void fetchCurrentUser()
  }, [])

  return { user, session, isLoading, isAuthenticated }
}
