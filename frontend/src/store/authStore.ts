import { create } from 'zustand'

/** Public user shape returned by GET /api/v1/auth/me */
export interface AuthUser {
  id: string
  githubId?: number | null
  githubLogin: string
  githubName: string | null
  githubAvatarUrl: string | null
  email: string | null
}

export interface SessionInfo {
  id: string
  createdAt: string
  lastActivityAt: string
  idleExpiresAt: string
  absoluteExpiresAt: string
  remainingIdleSeconds: number
  remainingAbsoluteSeconds: number
}

interface AuthState {
  user: AuthUser | null
  session: SessionInfo | null
  isLoading: boolean
  isAuthenticated: boolean
  sessionExpiredReason: string | null

  setUser: (user: AuthUser, session?: SessionInfo | null) => void
  setSession: (session: SessionInfo | null) => void
  setSessionExpiredReason: (reason: string | null) => void
  clearUser: () => void
  setLoading: (loading: boolean) => void
}

/**
 * Zustand auth store.
 * Populated by `useAuth` hook on mount via GET /api/v1/auth/me.
 * Cleared on logout, idle expiration, or 401.
 */
export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  session: null,
  isLoading: true,
  isAuthenticated: false,
  sessionExpiredReason: null,

  setUser: (user, session = null) =>
    set({ user, session, isAuthenticated: true, isLoading: false, sessionExpiredReason: null }),

  setSession: (session) => set({ session }),

  setSessionExpiredReason: (reason) => set({ sessionExpiredReason: reason }),

  clearUser: () =>
    set({ user: null, session: null, isAuthenticated: false, isLoading: false }),

  setLoading: (loading) => set({ isLoading: loading }),
}))
