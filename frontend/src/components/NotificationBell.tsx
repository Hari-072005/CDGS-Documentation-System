import { useState, useEffect, useRef, useCallback, type ReactNode } from 'react'
import { api } from '../lib/api'
import { useAuthStore } from '../store/authStore'

interface NotificationItem {
  id: string
  type: 'push_received' | 'pipeline_queued' | 'pipeline_success' | 'pipeline_failed' | 'docs_generated'
  title: string
  body: string
  commit_sha: string | null
  branch: string | null
  is_read: boolean
  created_at: string
}

const TYPE_ICONS: Record<NotificationItem['type'], ReactNode> = {
  push_received: (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="text-blue-400">
      <path d="M8 2V11M8 11L4.5 7.5M8 11L11.5 7.5M2 14H14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  pipeline_queued: (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="text-amber-400">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
    </svg>
  ),
  pipeline_success: (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="text-emerald-400">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.5 8L7 9.5L10.5 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  pipeline_failed: (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="text-rose-400">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 6L10 10M10 6L6 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  docs_generated: (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="text-brand-300">
      <path d="M3 3H10L13 6V13H3V3Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M6 8H10M6 10.5H9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
}

const TYPE_TITLE_COLOR: Record<NotificationItem['type'], string> = {
  push_received: 'text-blue-300 font-medium',
  pipeline_queued: 'text-amber-300 font-medium',
  pipeline_success: 'text-emerald-400 font-medium',
  pipeline_failed: 'text-rose-400 font-medium',
  docs_generated: 'text-brand-300 font-medium',
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

let activeNotificationsPromise: Promise<unknown> | null = null

export default function NotificationBell() {
  const { isAuthenticated } = useAuthStore()
  const [open, setOpen] = useState(false)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)

  const fetchNotifications = useCallback((silent = false) => {
    if (!isAuthenticated) return

    // If already in flight, reuse existing promise
    if (activeNotificationsPromise) return

    if (!silent) setLoading(true)
    activeNotificationsPromise = api
      .get<{ success: boolean; data: { notifications: NotificationItem[]; unreadCount: number } }>(
        '/notifications?limit=20',
      )
      .then((res) => {
        setNotifications(res.data.data.notifications ?? [])
        setUnreadCount(res.data.data.unreadCount ?? 0)
      })
      .catch(() => {})
      .finally(() => {
        activeNotificationsPromise = null
        if (!silent) setLoading(false)
      })
  }, [isAuthenticated])

  useEffect(() => {
    if (!isAuthenticated) return

    // Defer nonessential notifications fetch slightly so critical route data loads first
    const timer = setTimeout(() => {
      fetchNotifications()
    }, 200)

    const interval = setInterval(() => fetchNotifications(true), 15000)
    return () => {
      clearTimeout(timer)
      clearInterval(interval)
    }
  }, [isAuthenticated, fetchNotifications])

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  async function handleMarkAllRead() {
    try {
      await api.post('/notifications/read', {})
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
      setUnreadCount(0)
    } catch {}
  }

  async function handleMarkRead(id: string) {
    try {
      await api.post('/notifications/read', { id })
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
      )
      setUnreadCount((c) => Math.max(0, c - 1))
    } catch {}
  }

  if (!isAuthenticated) return null

  return (
    <div className="relative" ref={panelRef}>
      {/* Bell Button */}
      <button
        id="notification-bell"
        type="button"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        onClick={() => {
          setOpen((o) => !o)
          if (!open) fetchNotifications()
        }}
        className="relative flex items-center justify-center w-8 h-8 rounded-lg
                   border border-white/10 bg-surface-card text-slate-300
                   hover:bg-surface-50 hover:text-white hover:border-white/20
                   transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex items-center justify-center
                           w-4 h-4 rounded-full bg-brand-500 text-white text-[9px] font-bold
                           ring-2 ring-surface">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Notification Panel */}
      {open && (
        <div
          className="absolute right-0 top-11 w-96 max-h-[500px] flex flex-col
                     bg-surface-overlay border border-white/10 shadow-elevated z-50
                     rounded-xl overflow-hidden animate-slide-up"
          role="dialog"
          aria-label="Notifications panel"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-surface-subtle border-b border-white/[0.06]">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-300 border border-brand-500/30 font-mono">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[11px] text-brand-400 hover:text-brand-300 transition-colors font-medium hover:underline"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => fetchNotifications()}
                className="text-slate-400 hover:text-white transition-colors p-1 rounded hover:bg-white/5"
                title="Refresh notifications"
                aria-label="Refresh notifications"
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                  <path d="M14 8A6 6 0 1 1 8 2M14 2V8H8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
          </div>

          {/* Notifications Scrollable List */}
          <div className="flex-1 overflow-y-auto max-h-[400px] divide-y divide-white/[0.04]">
            {loading ? (
              <div className="flex justify-center py-12">
                <div className="w-5 h-5 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <div className="w-9 h-9 mx-auto mb-2 rounded-lg bg-white/[0.04] border border-white/5 flex items-center justify-center text-slate-400">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                </div>
                <p className="text-xs font-medium text-slate-300">No notifications yet</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Pipeline and documentation events will appear here.</p>
              </div>
            ) : (
              <ul>
                {notifications.map((n) => (
                  <li
                    key={n.id}
                    onClick={() => {
                      if (!n.is_read) void handleMarkRead(n.id)
                    }}
                    className={`p-3 transition-colors cursor-pointer ${
                      n.is_read
                        ? 'bg-transparent hover:bg-white/[0.02] opacity-75'
                        : 'bg-white/[0.03] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="shrink-0 mt-0.5 p-1 rounded-md bg-white/[0.04] border border-white/10">
                        {TYPE_ICONS[n.type]}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <p className={`text-xs ${TYPE_TITLE_COLOR[n.type]} truncate`}>
                            {n.title}
                          </p>
                          {!n.is_read && (
                            <span className="w-1.5 h-1.5 rounded-full bg-brand-400 shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-300 leading-relaxed break-words font-sans">
                          {n.body}
                        </p>

                        <div className="flex items-center gap-2 mt-2 pt-1 border-t border-white/[0.04]">
                          {n.commit_sha && (
                            <span className="font-mono text-[10px] text-slate-400 bg-white/[0.04] px-1.5 py-0.5 rounded border border-white/5">
                              sha: {n.commit_sha.slice(0, 7)}
                            </span>
                          )}
                          {n.branch && (
                            <span className="font-mono text-[10px] text-brand-300 bg-brand-500/10 px-1.5 py-0.5 rounded border border-brand-500/20">
                              {n.branch}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-500 ml-auto font-medium">
                            {timeAgo(n.created_at)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Footer Bar */}
          {notifications.length > 0 && (
            <div className="px-4 py-2 bg-surface-subtle border-t border-white/[0.06] flex items-center justify-between text-[10px] text-slate-400">
              <span>{notifications.length} recent notifications</span>
              <span className="font-mono text-slate-500">CDGS Engine</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
