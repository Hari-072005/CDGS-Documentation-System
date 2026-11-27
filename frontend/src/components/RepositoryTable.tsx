import { Link } from 'react-router-dom'
import type { Repository } from './RepositoryCard'

interface RepositoryTableProps {
  repositories: Repository[]
  onDelete?: (id: string) => void
  isDeleting?: string | null
}

const LANG_COLORS: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#f1e05a',
  Python: '#3572A5',
  Java: '#b07219',
  Go: '#00ADD8',
  Rust: '#dea584',
  HTML: '#e34c26',
  CSS: '#563d7c',
  Shell: '#89e051',
}

/**
 * RepositoryTable — table view of imported repositories inspired by GitHub and Linear.
 */
export default function RepositoryTable({
  repositories,
  onDelete,
  isDeleting,
}: RepositoryTableProps) {
  if (repositories.length === 0) {
    return (
      <div className="glass-card p-12 text-center">
        <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-white/[0.04] border border-white/10
                        flex items-center justify-center text-slate-400">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          </svg>
        </div>
        <p className="text-slate-200 font-medium text-sm mb-1">No repositories connected</p>
        <p className="text-slate-400 text-xs">Import a GitHub repository to trigger architectural analysis and documentation builds.</p>
      </div>
    )
  }

  return (
    <div className="glass-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left" aria-label="Imported repositories">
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
            {repositories.map((repo) => {
              const langColor = (repo.language && LANG_COLORS[repo.language]) ?? '#8b949e'

              return (
                <tr
                  key={repo.id}
                  id={`repo-row-${repo.id}`}
                  className="hover:bg-white/[0.025] transition-colors duration-100 group"
                >
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-400 shrink-0">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <Link
                          to={`/repositories/${repo.id}`}
                          className="font-medium text-xs sm:text-sm text-slate-100 group-hover:text-brand-300 transition-colors block truncate"
                        >
                          {repo.full_name}
                        </Link>
                        {repo.description && (
                          <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-1">
                            {repo.description}
                          </p>
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="px-5 py-3.5 hidden md:table-cell">
                    {repo.language ? (
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full inline-block"
                          style={{ backgroundColor: langColor }}
                        />
                        <span className="text-xs text-slate-300">{repo.language}</span>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>

                  <td className="px-5 py-3.5 hidden lg:table-cell">
                    <span
                      className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border ${
                        repo.is_private
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                      }`}
                    >
                      {repo.is_private ? 'Private' : 'Public'}
                    </span>
                  </td>

                  <td className="px-5 py-3.5 hidden xl:table-cell text-xs text-slate-300 font-mono">
                    {new Date(repo.created_at).toLocaleDateString()}
                  </td>

                  <td className="px-5 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Link
                        to={`/repositories/${repo.id}`}
                        id={`view-repo-${repo.id}`}
                        className="btn-secondary text-xs !py-1 !px-2.5"
                      >
                        Workbench →
                      </Link>
                      {onDelete && (
                        <button
                          id={`delete-repo-${repo.id}`}
                          type="button"
                          disabled={isDeleting === repo.id}
                          onClick={() => onDelete(repo.id)}
                          className="btn-danger text-xs !py-1 !px-2"
                          title="Disconnect repository"
                        >
                          {isDeleting === repo.id ? (
                            <span className="flex items-center gap-1">
                              <span className="w-3 h-3 rounded-full border border-rose-400 border-t-transparent animate-spin" />
                              Removing…
                            </span>
                          ) : (
                            'Disconnect'
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
