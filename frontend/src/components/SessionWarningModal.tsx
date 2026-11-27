
interface SessionWarningModalProps {
  isOpen: boolean
  remainingSeconds: number
  onStaySignedIn: () => void
  onLogout: () => void
  isRefreshing?: boolean
}

/**
 * SessionWarningModal
 * Appears 2 minutes before inactivity timeout with live countdown.
 * Allows extending session or immediate logout.
 */
export default function SessionWarningModal({
  isOpen,
  remainingSeconds,
  onStaySignedIn,
  onLogout,
  isRefreshing = false,
}: SessionWarningModalProps) {
  if (!isOpen) return null

  const minutes = Math.floor(remainingSeconds / 60)
  const seconds = remainingSeconds % 60
  const formattedCountdown = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-warning-title"
      aria-describedby="session-warning-desc"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-500/30 bg-[#0f1118] p-6 shadow-2xl shadow-amber-500/10 text-center">
        {/* Warning Icon with pulsating ring */}
        <div className="relative mx-auto mb-4 w-14 h-14 flex items-center justify-center rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
          <span className="absolute inset-0 rounded-full animate-ping bg-amber-400/20" />
          <svg
            className="w-7 h-7 relative z-10"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </div>

        {/* Heading */}
        <h2 id="session-warning-title" className="text-xl font-bold text-white mb-2">
          Session Expiring Soon
        </h2>

        {/* Description */}
        <p id="session-warning-desc" className="text-sm text-slate-300 mb-6 leading-relaxed">
          You have been inactive for nearly 30 minutes. To protect your repository data, your session will automatically end in:
        </p>

        {/* Big Countdown Timer */}
        <div
          data-testid="session-countdown"
          className="mb-8 py-3 px-6 mx-auto w-fit rounded-xl bg-slate-900 border border-amber-500/40 text-amber-400 font-mono text-3xl font-bold tracking-widest shadow-inner"
        >
          {formattedCountdown}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            type="button"
            onClick={onStaySignedIn}
            disabled={isRefreshing}
            className="w-full sm:w-auto flex-1 inline-flex items-center justify-center px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 active:scale-[0.98] transition-all shadow-md focus:outline-none focus:ring-2 focus:ring-brand-400 disabled:opacity-50"
          >
            {isRefreshing ? (
              <>
                <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                Refreshing…
              </>
            ) : (
              'Stay signed in'
            )}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700/80 border border-white/10 active:scale-[0.98] transition-all focus:outline-none focus:ring-2 focus:ring-slate-500"
          >
            Log out
          </button>
        </div>
      </div>
    </div>
  )
}
