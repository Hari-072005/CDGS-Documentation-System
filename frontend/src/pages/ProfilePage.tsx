import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuthStore } from '../store/authStore'

/**
 * ProfilePage — /profile (protected)
 * Shows user info and logout action.
 */
export default function ProfilePage() {
  const { user, clearUser } = useAuthStore()
  const navigate = useNavigate()

  async function handleLogout() {
    try {
      await api.post('/auth/logout')
      clearUser()
      toast.success('Signed out successfully')
      navigate('/login')
    } catch {
      toast.error('Logout failed. Please try again.')
    }
  }

  if (!user) return null

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 animate-slide-up space-y-6">
      <div className="pb-4 border-b border-white/[0.08]">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Account & Credentials</h1>
        <p className="text-sm text-slate-400 mt-1">
          GitHub OAuth session details, token encryption status, and account settings.
        </p>
      </div>

      {/* User card */}
      <div className="glass-card p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-4">
          {user.githubAvatarUrl ? (
            <img
              src={user.githubAvatarUrl}
              alt="Your avatar"
              width={64}
              height={64}
              className="w-16 h-16 rounded-xl ring-2 ring-white/10 aspect-square object-cover"
            />
          ) : (
            <div className="w-16 h-16 rounded-xl bg-brand-600 flex items-center justify-center
                            text-xl font-bold text-white ring-2 ring-white/10">
              {(user.githubName ?? user.githubLogin)[0]?.toUpperCase()}
            </div>
          )}
          <div>
            <h2 className="text-xl font-bold text-slate-100">
              {user.githubName ?? user.githubLogin}
            </h2>
            <p className="text-xs font-mono text-slate-400 mt-0.5">@{user.githubLogin}</p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-white/[0.06]">
          {[
            { dt: 'GitHub Login', dd: `@${user.githubLogin}`, id: 'profile-login', isMono: true },
            { dt: 'Display Name', dd: user.githubName ?? '—', id: 'profile-name', isMono: false },
            { dt: 'Email', dd: user.email ?? 'Not shared', id: 'profile-email', isMono: false },
            { dt: 'Account ID', dd: user.id.slice(0, 12) + '…', id: 'profile-id', isMono: true },
          ].map(({ dt, dd, id: elementId, isMono }) => (
            <div key={dt} id={elementId}>
              <dt className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">{dt}</dt>
              <dd className={`text-sm font-medium text-slate-200 ${isMono ? 'font-mono' : ''}`}>{dd}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Session Protection Card */}
      <div className="glass-card p-6">
        <div className="flex items-center gap-2 mb-2">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-400" aria-hidden="true">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <h2 className="text-sm font-semibold text-slate-200">Session & Security Protections</h2>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed mb-3">
          Your GitHub personal access token is encrypted at rest using AES-256-GCM. Session JWTs are transmitted exclusively via HttpOnly Secure SameSite cookies with double-submit CSRF tokens.
        </p>
        <span className="badge-emerald font-mono text-[10px]">
          AES-256-GCM Encryption Active
        </span>
      </div>

      {/* Danger zone */}
      <div className="glass-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-200">Sign Out of Session</h2>
          <p className="text-xs text-slate-400 mt-0.5">Clears local state and revokes authentication cookies.</p>
        </div>
        <button
          id="profile-logout"
          type="button"
          onClick={() => { void handleLogout() }}
          className="btn-danger"
        >
          Sign Out
        </button>
      </div>
    </div>
  )
}
