import { useState, useEffect, lazy, Suspense } from 'react'
import toast from 'react-hot-toast'
import { api } from '../lib/api'
import RepositoryTable from '../components/RepositoryTable'
import type { Repository } from '../components/RepositoryCard'

// Lazy-load modal to keep initial Repositories chunk minimal
const ImportRepositoryModal = lazy(() => import('../components/ImportRepositoryModal'))

let activeReposPromise: Promise<Repository[]> | null = null

async function getRepositories(force = false): Promise<Repository[]> {
  if (!force && activeReposPromise) {
    return activeReposPromise
  }
  activeReposPromise = api
    .get<{ success: boolean; data: { repositories: Repository[] } }>('/repositories')
    .then((res) => res.data.data.repositories)
    .finally(() => {
      activeReposPromise = null
    })
  return activeReposPromise
}

/**
 * Layout-stable skeleton table that eliminates layout shift (CLS)
 * and paints a meaningful UI immediately while repositories data is fetched.
 */
function RepositoryTableSkeleton() {
  return (
    <div className="glass-card overflow-hidden" aria-label="Loading repositories">
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-white/[0.08] bg-surface-subtle">
              <th className="px-5 py-3 text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                Repository
              </th>
              <th className="px-5 py-3 text-[11px] font-semibold text-slate-300 uppercase tracking-wider hidden md:table-cell">
                Primary Language
              </th>
              <th className="px-5 py-3 text-[11px] font-semibold text-slate-300 uppercase tracking-wider hidden lg:table-cell">
                Visibility
              </th>
              <th className="px-5 py-3 text-[11px] font-semibold text-slate-300 uppercase tracking-wider hidden xl:table-cell">
                Connected
              </th>
              <th className="px-5 py-3 text-[11px] font-semibold text-slate-300 uppercase tracking-wider text-right">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {[1, 2, 3, 4, 5].map((i) => (
              <tr key={i} className="animate-pulse">
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 shrink-0" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-4 bg-white/10 rounded w-48" />
                      <div className="h-3 bg-white/5 rounded w-72 hidden sm:block" />
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3.5 hidden md:table-cell">
                  <div className="h-4 bg-white/5 rounded w-20" />
                </td>
                <td className="px-5 py-3.5 hidden lg:table-cell">
                  <div className="h-4 bg-white/5 rounded-full w-14" />
                </td>
                <td className="px-5 py-3.5 hidden xl:table-cell">
                  <div className="h-4 bg-white/5 rounded w-24" />
                </td>
                <td className="px-5 py-3.5 text-right">
                  <div className="inline-block h-6 bg-white/5 rounded w-24" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/**
 * RepositoriesPage — /repositories (protected)
 * Lists imported repos and allows importing new ones with search & filtering.
 */
export default function RepositoriesPage() {
  const [repos, setRepos] = useState<Repository[]>([])
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    document.title = 'Repositories — CDGS Continuous Documentation'
    fetchRepos()
  }, [])

  function fetchRepos(force = false) {
    setLoading(true)
    getRepositories(force)
      .then((data) => setRepos(data))
      .catch(() => toast.error('Failed to load repositories'))
      .finally(() => setLoading(false))
  }

  async function handleDelete(id: string) {
    const repo = repos.find((r) => r.id === id)
    if (!repo) return

    if (!window.confirm(`Disconnect "${repo.full_name}"? This only removes the local connection.`)) {
      return
    }

    setDeleting(id)
    try {
      await api.delete(`/repositories/${id}`)
      setRepos((prev) => prev.filter((r) => r.id !== id))
      toast.success(`${repo.full_name} disconnected.`)
    } catch {
      toast.error('Failed to disconnect repository.')
    } finally {
      setDeleting(null)
    }
  }

  function handleImported(repo: Repository) {
    setRepos((prev) => [repo, ...prev])
  }

  const importedIds = repos.map((r) => r.github_repo_id as unknown as number)

  const filteredRepos = repos.filter((r) => {
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase()
    return (
      r.full_name.toLowerCase().includes(q) ||
      (r.language && r.language.toLowerCase().includes(q)) ||
      (r.description && r.description.toLowerCase().includes(q))
    )
  })

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 animate-slide-up space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Repositories
            </h1>
            <span className="badge-neutral font-mono text-slate-300">
              {repos.length} {repos.length === 1 ? 'repository' : 'repositories'}
            </span>
          </div>
          <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
            Connected GitHub repositories available for Tree-sitter AST analysis, diagram generation, and documentation builds.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              fetchRepos(true)
              toast.success('Repositories refreshed!')
            }}
            className="btn-secondary"
            aria-label="Refresh repositories"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={loading ? 'animate-spin' : ''}
              aria-hidden="true"
            >
              <path d="M14 8A6 6 0 1 1 8 2M14 2V8H8" />
            </svg>
            Refresh
          </button>
          <button
            id="open-import-modal"
            type="button"
            onClick={() => setModalOpen(true)}
            className="btn-primary"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <path d="M8 2V14M2 8H14" />
            </svg>
            Import Repository
          </button>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>
          <input
            type="text"
            placeholder="Filter by repository name or language…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Filter repositories"
            className="input-clean w-full pl-9"
          />
        </div>
        {searchQuery && (
          <span className="text-xs text-slate-300 font-mono">
            Showing {filteredRepos.length} of {repos.length}
          </span>
        )}
      </div>

      {/* Table / Skeleton Loading State */}
      {loading ? (
        <RepositoryTableSkeleton />
      ) : (
        <RepositoryTable
          repositories={filteredRepos}
          onDelete={(id) => { void handleDelete(id) }}
          isDeleting={deleting}
        />
      )}

      {/* Lazy-loaded Import modal */}
      {modalOpen && (
        <Suspense fallback={null}>
          <ImportRepositoryModal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            onImported={handleImported}
            alreadyImportedIds={importedIds}
          />
        </Suspense>
      )}
    </div>
  )
}
