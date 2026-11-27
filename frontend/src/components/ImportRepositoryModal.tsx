import { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import { api } from '../lib/api'
import type { Repository } from './RepositoryCard'

interface GitHubRepo {
  id: number
  name: string
  full_name: string
  owner: { login: string }
  private: boolean
  description: string | null
  language: string | null
}

interface ImportRepositoryModalProps {
  open: boolean
  onClose: () => void
  onImported: (repo: Repository) => void
  alreadyImportedIds: number[]
}

/**
 * ImportRepositoryModal — fetches the user's GitHub repos via the backend
 * and allows importing one at a time with clean Linear/Vercel modal aesthetic.
 */
export default function ImportRepositoryModal({
  open,
  onClose,
  onImported,
  alreadyImportedIds,
}: ImportRepositoryModalProps) {
  const [repos, setRepos] = useState<GitHubRepo[]>([])
  const [loading, setLoading] = useState(false)
  const [importing, setImporting] = useState<number | null>(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!open) return
    setLoading(true)
    setSearch('')

    api
      .get<{ success: boolean; data: { repos: GitHubRepo[] } }>('/github/repos')
      .then((res) => setRepos(res.data.data.repos))
      .catch(() => {
        setRepos([])
      })
      .finally(() => setLoading(false))
  }, [open])

  // Close on Escape key
  useEffect(() => {
    if (!open) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  const filtered = repos.filter(
    (r) =>
      !alreadyImportedIds.includes(r.id) &&
      r.full_name.toLowerCase().includes(search.toLowerCase()),
  )

  async function handleImport(repo: GitHubRepo) {
    setImporting(repo.id)
    try {
      const res = await api.post<{ success: boolean; data: { repository: Repository } }>(
        '/repositories',
        {
          github_repo_id: repo.id,
          owner: repo.owner.login,
          name: repo.name,
        },
      )
      onImported(res.data.data.repository)
      toast.success(`${repo.full_name} imported!`)
      onClose()
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Failed to import repository'
      toast.error(message)
    } finally {
      setImporting(null)
    }
  }

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import a repository"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-lg bg-surface-card border border-white/[0.1] rounded-2xl shadow-elevated p-5 sm:p-6 animate-slide-up flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/[0.06]">
          <div>
            <h2 className="text-base font-bold tracking-tight text-white">Import Repository</h2>
            <p className="text-xs text-slate-400 mt-0.5">Select a GitHub repository to connect to CDGS continuous documentation.</p>
          </div>
          <button
            id="import-modal-close"
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/[0.06] text-slate-400 hover:text-white
                       transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
            aria-label="Close"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Search */}
        <div className="relative mb-3">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>
          <input
            id="import-repo-search"
            type="search"
            placeholder="Search your GitHub repositories…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-clean w-full pl-9"
            aria-label="Search repositories"
          />
        </div>

        {/* Repo list */}
        <div className="flex-1 overflow-y-auto space-y-1 divide-y divide-white/[0.04]">
          {loading ? (
            <div className="flex justify-center py-10">
              <div className="w-5 h-5 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-center text-slate-400 py-10 text-xs">
              {repos.length === 0
                ? 'No repositories found on your GitHub account.'
                : 'All matching repositories have already been imported.'}
            </p>
          ) : (
            filtered.map((repo) => (
              <div
                key={repo.id}
                id={`import-repo-item-${repo.id}`}
                className="flex items-center justify-between gap-3 px-3 py-2.5
                           rounded-lg hover:bg-white/[0.03] transition-colors group"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold text-slate-200 truncate group-hover:text-white">
                      {repo.full_name}
                    </p>
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.2 rounded border ${
                        repo.private
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                      }`}
                    >
                      {repo.private ? 'Private' : 'Public'}
                    </span>
                  </div>
                  {repo.description && (
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">{repo.description}</p>
                  )}
                </div>
                <button
                  id={`import-btn-${repo.id}`}
                  type="button"
                  disabled={importing === repo.id}
                  onClick={() => { void handleImport(repo) }}
                  className="shrink-0 btn-primary text-xs !py-1 !px-2.5"
                >
                  {importing === repo.id ? (
                    <span className="flex items-center gap-1">
                      <span className="w-3 h-3 rounded-full border border-white border-t-transparent animate-spin" />
                      Importing…
                    </span>
                  ) : (
                    'Import'
                  )}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
