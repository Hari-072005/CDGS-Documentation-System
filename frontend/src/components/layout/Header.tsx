import { Link } from 'react-router-dom'
import Nav from './Nav'
import UserMenu from '../UserMenu'
import AuthButton from '../AuthButton'
import NotificationBell from '../NotificationBell'
import { useAuthStore } from '../../store/authStore'

/**
 * Site-wide header — shows UserMenu when authenticated, AuthButton otherwise.
 */
export default function Header() {
  const { isAuthenticated, user, isLoading } = useAuthStore()

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.08] backdrop-blur-md bg-surface/90">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14">
          {/* Logo */}
          <Link
            to="/"
            id="header-logo"
            className="flex items-center gap-2.5 group focus-visible:outline-none"
          >
            <div className="w-7 h-7 rounded-md bg-brand-600 border border-brand-400/40
                            flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]
                            group-hover:bg-brand-500 transition-colors">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M2.5 4.5L8 1.5L13.5 4.5V8.5C13.5 12 11 14.5 8 15C5 14.5 2.5 12 2.5 8.5V4.5Z"
                  stroke="white" strokeWidth="1.5" strokeLinejoin="round"
                />
                <path
                  d="M5.5 8L7.25 9.75L10.5 6.5"
                  stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                />
              </svg>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm tracking-tight text-white">CDGS</span>
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 bg-white/[0.04] px-1.5 py-0.5 rounded border border-white/5 hidden sm:inline-block">
                v1.0
              </span>
            </div>
          </Link>

          {/* Right side */}
          <div className="flex items-center gap-3">
            <Nav />

            {/* Notification Bell — authenticated only */}
            {isAuthenticated && <NotificationBell />}

            {/* Auth control */}
            {isLoading ? (
              <div className="w-8 h-8 rounded-full bg-white/5 animate-pulse" aria-label="Loading" />
            ) : isAuthenticated && user ? (
              <UserMenu user={user} />
            ) : (
              <AuthButton size="sm" />
            )}
          </div>
        </div>
      </div>
    </header>
  )
}

