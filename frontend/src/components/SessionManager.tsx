import { useEffect, useState, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { api } from '../lib/api'
import { useAuthStore } from '../store/authStore'
import SessionWarningModal from './SessionWarningModal'

const IDLE_TIMEOUT_MS = 30 * 60 * 1000 // 30 minutes
const WARNING_BEFORE_MS = 2 * 60 * 1000 // 2 minutes
const WARNING_THRESHOLD_MS = IDLE_TIMEOUT_MS - WARNING_BEFORE_MS // 28 minutes
const ACTIVITY_THROTTLE_MS = 60 * 1000 // 1 minute throttle for backend ping
const BROADCAST_CHANNEL_NAME = 'cdgs_session_channel'

interface SessionBroadcastMessage {
  type: 'USER_ACTIVITY' | 'SESSION_REFRESHED' | 'LOGOUT' | 'SESSION_EXPIRED'
  timestamp: number
  reason?: string
}

/**
 * SessionManager
 * Global session orchestrator for authenticated users.
 * Enforces 30-minute inactivity timeout with a 2-minute warning modal,
 * throttled user activity tracking, and multi-tab synchronization via BroadcastChannel.
 */
export default function SessionManager() {
  const { isAuthenticated, clearUser, setSessionExpiredReason } = useAuthStore()
  const navigate = useNavigate()

  const [isWarningOpen, setIsWarningOpen] = useState(false)
  const [remainingSeconds, setRemainingSeconds] = useState(120)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const lastActivityRef = useRef<number>(Date.now())
  const lastBackendPingRef = useRef<number>(Date.now())
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null)
  const isWarningOpenRef = useRef<boolean>(false)

  // Keep ref in sync for event listeners
  useEffect(() => {
    isWarningOpenRef.current = isWarningOpen
  }, [isWarningOpen])

  /**
   * Broadcasts an event to all other open tabs.
   */
  const broadcast = useCallback((type: SessionBroadcastMessage['type'], reason?: string) => {
    const payload: SessionBroadcastMessage = {
      type,
      timestamp: Date.now(),
      reason,
    }
    if (broadcastChannelRef.current) {
      try {
        broadcastChannelRef.current.postMessage(payload)
      } catch {
        // BroadcastChannel failed, fallback to localStorage
      }
    }
    // Fallback via localStorage storage event (no tokens stored, only event name)
    try {
      localStorage.setItem('cdgs_session_sync', JSON.stringify(payload))
    } catch {
      // Storage unavailable
    }
  }, [])

  /**
   * Resets local activity timers and hides warning modal.
   */
  const resetLocalTimer = useCallback(() => {
    lastActivityRef.current = Date.now()
    if (isWarningOpenRef.current) {
      setIsWarningOpen(false)
    }
  }, [])

  /**
   * Handles user logout.
   */
  const handleLogout = useCallback(async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      // Ignore network errors on logout
    } finally {
      broadcast('LOGOUT')
      clearUser()
      navigate('/login', { replace: true })
    }
  }, [broadcast, clearUser, navigate])

  /**
   * Handles session expiration.
   */
  const handleSessionExpired = useCallback(
    (reason: string = 'Your session has expired due to inactivity. Please sign in again.') => {
      setIsWarningOpen(false)
      broadcast('SESSION_EXPIRED', reason)
      setSessionExpiredReason(reason)
      clearUser()
      toast.error(reason)
      navigate('/login?expired=true', { replace: true })
    },
    [broadcast, clearUser, navigate, setSessionExpiredReason],
  )

  /**
   * "Stay signed in" button action: refreshes server-side sliding idle expiration.
   */
  const handleStaySignedIn = useCallback(async () => {
    setIsRefreshing(true)
    try {
      const res = await api.post('/auth/session/refresh')
      if (res.data?.success) {
        resetLocalTimer()
        broadcast('SESSION_REFRESHED')
        toast.success('Session extended successfully.')
      } else {
        handleSessionExpired()
      }
    } catch {
      handleSessionExpired()
    } finally {
      setIsRefreshing(false)
    }
  }, [broadcast, handleSessionExpired, resetLocalTimer])

  // ── Multi-tab synchronization ───────────────────────────────────────────
  useEffect(() => {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME)
      broadcastChannelRef.current = channel

      channel.onmessage = (event: MessageEvent<SessionBroadcastMessage>) => {
        const { type, reason } = event.data || {}
        if (type === 'USER_ACTIVITY' || type === 'SESSION_REFRESHED') {
          resetLocalTimer()
        } else if (type === 'LOGOUT') {
          clearUser()
          navigate('/login', { replace: true })
        } else if (type === 'SESSION_EXPIRED') {
          clearUser()
          setSessionExpiredReason(reason || 'Session expired in another tab.')
          navigate('/login?expired=true', { replace: true })
        }
      }
    }

    // Storage event listener fallback
    const handleStorageEvent = (e: StorageEvent) => {
      if (e.key === 'cdgs_session_sync' && e.newValue) {
        try {
          const data: SessionBroadcastMessage = JSON.parse(e.newValue)
          if (data.type === 'USER_ACTIVITY' || data.type === 'SESSION_REFRESHED') {
            resetLocalTimer()
          } else if (data.type === 'LOGOUT') {
            clearUser()
            navigate('/login', { replace: true })
          } else if (data.type === 'SESSION_EXPIRED') {
            clearUser()
            setSessionExpiredReason(data.reason || 'Session expired in another tab.')
            navigate('/login?expired=true', { replace: true })
          }
        } catch {
          // Ignore parse errors
        }
      }
    }

    window.addEventListener('storage', handleStorageEvent)

    return () => {
      if (broadcastChannelRef.current) {
        broadcastChannelRef.current.close()
        broadcastChannelRef.current = null
      }
      window.removeEventListener('storage', handleStorageEvent)
    }
  }, [clearUser, navigate, resetLocalTimer, setSessionExpiredReason])

  // ── Activity tracking (throttled) ────────────────────────────────────────
  useEffect(() => {
    if (!isAuthenticated) return

    const handleUserActivity = () => {
      // Do not track activity in hidden background tabs
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return
      }

      // If warning modal is already displayed, user must interact with the modal explicitly
      if (isWarningOpenRef.current) {
        return
      }

      const now = Date.now()
      lastActivityRef.current = now

      // Throttle backend touch ping
      if (now - lastBackendPingRef.current >= ACTIVITY_THROTTLE_MS) {
        lastBackendPingRef.current = now
        api.post('/auth/session/touch').catch(() => {
          // If session expired in backend, the 401 interceptor handles redirection
        })
        broadcast('USER_ACTIVITY')
      }
    }

    const activityEvents = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart']
    activityEvents.forEach((evt) => {
      window.addEventListener(evt, handleUserActivity, { passive: true })
    })

    return () => {
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, handleUserActivity)
      })
    }
  }, [isAuthenticated, broadcast])

  // ── Session timer heartbeat (runs every second) ──────────────────────────
  useEffect(() => {
    if (!isAuthenticated) {
      setIsWarningOpen(false)
      return
    }

    const interval = setInterval(() => {
      const now = Date.now()
      const inactiveMs = now - lastActivityRef.current

      if (inactiveMs >= IDLE_TIMEOUT_MS) {
        handleSessionExpired()
      } else if (inactiveMs >= WARNING_THRESHOLD_MS) {
        const remainingMs = IDLE_TIMEOUT_MS - inactiveMs
        const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000))
        setRemainingSeconds(remainingSec)
        setIsWarningOpen(true)
      } else {
        if (isWarningOpenRef.current) {
          setIsWarningOpen(false)
        }
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [isAuthenticated, handleSessionExpired])

  return (
    <SessionWarningModal
      isOpen={isWarningOpen}
      remainingSeconds={remainingSeconds}
      onStaySignedIn={handleStaySignedIn}
      onLogout={handleLogout}
      isRefreshing={isRefreshing}
    />
  )
}
