import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { api, getErrorMessage } from '../lib/api'
import AuthButton from '../components/AuthButton'

/**
 * LoginPage — /login
 * Displays GitHub OAuth sign-in and standard credentials login.
 * Surfaces OAuth callback errors and session expiration notices.
 */
export default function LoginPage() {
  const { isAuthenticated, isLoading, sessionExpiredReason, setUser } = useAuthStore()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)

  const oauthError = searchParams.get('error')
  const errorType = searchParams.get('error_type')
  const is2FaError = errorType === '2fa_required' || (oauthError ? /two-factor|2fa/i.test(oauthError) : false)
  const isExpired = searchParams.get('expired') === 'true' || Boolean(sessionExpiredReason)

  useEffect(() => {
    const code = searchParams.get('code')
    const state = searchParams.get('state')
    if (code && state) {
      const rawApiUrl = (import.meta as any).env?.VITE_API_URL as string | undefined
      const base = rawApiUrl ? rawApiUrl.replace(/\/+$/, '') : ''
      window.location.replace(`${base}/api/v1/auth/github/callback?${searchParams.toString()}`)
      return
    }

    if (!isLoading && isAuthenticated) {
      navigate('/dashboard', { replace: true })
    }
  }, [isAuthenticated, isLoading, navigate, searchParams])

  const handleStandardLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginError(null)

    if (!email || !password) {
      setLoginError('Please enter both email and password.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.post('/auth/login', { email, password })
      if (res.data?.success && res.data?.data?.user) {
        setUser(res.data.data.user, res.data.data.session)
        navigate('/dashboard', { replace: true })
      } else {
        setLoginError(res.data?.message || 'Authentication failed.')
      }
    } catch (err) {
      setLoginError(getErrorMessage(err, 'Invalid email or password.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center animate-fade-in py-12">
      <div className="w-full max-w-md text-center px-4">
        {/* Logo mark */}
        <div className="w-16 h-16 mx-auto mb-6 rounded-2xl bg-brand-600 border border-brand-400/40
                        flex items-center justify-center shadow-lg shadow-brand-500/20">
          <svg width="30" height="30" viewBox="0 0 16 16" fill="none" aria-hidden="true">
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

        <h1 className="text-3xl font-bold text-white tracking-tight mb-2">
          Sign In to CDGS
        </h1>
        <p className="text-sm text-slate-400 mb-6 leading-relaxed max-w-sm mx-auto">
          Continuous architecture diagrams and technical documentation powered by AST-grounded repository intelligence.
        </p>

        {/* Session Expiration Warning Notice */}
        {isExpired && (
          <div
            data-testid="session-expired-alert"
            className="mb-6 p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs text-left flex items-start gap-3 shadow-lg"
          >
            <svg className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div>
              <p className="font-semibold text-white">Session Expired</p>
              <p className="mt-0.5 text-slate-300">
                {sessionExpiredReason || 'Your session has ended due to 30 minutes of inactivity. Please sign in again.'}
              </p>
            </div>
          </div>
        )}

        {/* GitHub 2FA Required Warning Notice */}
        {is2FaError && (
          <div
            data-testid="github-2fa-error-alert"
            className="mb-6 p-4 rounded-xl border border-rose-500/50 bg-rose-950/40 text-rose-200 text-xs text-left shadow-xl"
          >
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-rose-500/20 border border-rose-500/40 flex items-center justify-center shrink-0 text-rose-300">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-white text-sm">GitHub 2FA Verification Required</p>
                <p className="mt-1 text-slate-300 leading-relaxed">
                  {oauthError || 'CDGS requires mandatory two-factor authentication (2FA) for all accounts connecting via GitHub.'}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <a
                    href="https://github.com/settings/security"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-medium transition-colors"
                  >
                    <span>Enable 2FA in GitHub Security Settings</span>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                  </a>
                  <a
                    href="https://github.com/settings/applications"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-xs transition-colors"
                  >
                    <span>Revoke / Reauthorize</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* General OAuth Error Alert (Non-2FA) */}
        {oauthError && !is2FaError && (
          <div
            data-testid="oauth-error-alert"
            className="mb-6 p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs text-left flex items-start gap-3 shadow-lg"
          >
            <svg className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div>
              <p className="font-semibold text-white">GitHub Authentication Notice</p>
              <p className="mt-0.5 text-slate-300">{oauthError}</p>
            </div>
          </div>
        )}

        <div className="glass-card p-6 sm:p-8 flex flex-col gap-5 text-left">
          {/* GitHub OAuth Primary Action */}
          <AuthButton size="md" className="w-full justify-center" />

          {/* Divider */}
          <div className="relative my-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-white/10" />
            </div>
            <div className="relative flex justify-center text-[11px] uppercase tracking-wider text-slate-400">
              <span className="bg-[#11131b] px-3">or continue with email</span>
            </div>
          </div>

          {/* Standard Login Form */}
          <form onSubmit={handleStandardLogin} className="flex flex-col gap-3">
            {loginError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                {loginError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1" htmlFor="login-email">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="developer@example.com"
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-900 border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-colors"
                autoComplete="email"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1" htmlFor="login-password">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-900 border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-colors"
                autoComplete="current-password"
              />
            </div>

            <button
              id="login-submit"
              type="submit"
              disabled={isSubmitting}
              className="mt-1 w-full inline-flex items-center justify-center px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-slate-800 hover:bg-slate-700 border border-white/10 transition-colors disabled:opacity-50"
            >
              {isSubmitting ? 'Signing in…' : 'Sign In with Password'}
            </button>
          </form>

          <p className="text-[11px] text-slate-400 text-center leading-relaxed pt-2 border-t border-white/[0.06]">
            GitHub OAuth requests <code className="text-brand-300 font-mono">read:user</code>,{' '}
            <code className="text-brand-300 font-mono">user:email</code>, and{' '}
            <code className="text-brand-300 font-mono">repo</code> scopes.
          </p>
        </div>
      </div>
    </div>
  )
}
