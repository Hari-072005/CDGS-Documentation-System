import { Link } from 'react-router-dom'

export interface Repository {
  id: string
  user_id: string
  github_repo_id: number
  owner: string
  name: string
  full_name: string
  description: string | null
  language: string | null
  is_private: boolean
  default_branch: string
  selected_branch: string | null
  html_url: string | null
  clone_url: string | null
  is_active: boolean
  last_synced_at: string | null
  updated_at: string
  created_at: string
}

interface RepositoryCardProps {
  repo: Repository
}

const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: 'bg-blue-500/15 text-blue-300 border-blue-500/25',
  JavaScript: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/25',
  Python: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
  Go: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25',
  Rust: 'bg-orange-500/15 text-orange-300 border-orange-500/25',
  Java: 'bg-red-500/15 text-red-300 border-red-500/25',
  default: 'bg-slate-500/15 text-slate-300 border-slate-500/25',
}

function getLanguageColor(lang: string | null) {
  if (!lang) return LANGUAGE_COLORS.default
  return LANGUAGE_COLORS[lang] ?? LANGUAGE_COLORS.default
}

/**
 * RepositoryCard — displays a single imported repository.
 */
export default function RepositoryCard({ repo }: RepositoryCardProps) {
  const timeAgo = new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(
    Math.round((new Date(repo.updated_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
    'day',
  )

  return (
    <div className="card-interactive p-5 flex flex-col gap-3 group">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            to={`/repositories/${repo.id}`}
            id={`repo-card-${repo.id}`}
            className="font-semibold text-sm text-slate-100 group-hover:text-brand-300
                       transition-colors duration-150 truncate block"
          >
            {repo.owner}/{repo.name}
          </Link>
          {repo.html_url && (
            <a
              href={repo.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-slate-400 hover:text-slate-300 transition-colors inline-block mt-0.5"
            >
              github.com/{repo.full_name}
            </a>
          )}
        </div>

        {/* Private badge */}
        <span
          className={`shrink-0 text-[11px] font-medium font-mono px-2 py-0.5 rounded-full border ${
            repo.is_private
              ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
              : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
          }`}
        >
          {repo.is_private ? 'Private' : 'Public'}
        </span>
      </div>

      {/* Description */}
      {repo.description && (
        <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
          {repo.description}
        </p>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between mt-auto pt-2 border-t border-white/[0.04]">
        {repo.language && (
          <span
            className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${getLanguageColor(repo.language)}`}
          >
            {repo.language}
          </span>
        )}
        <span className="text-xs text-slate-400 font-mono ml-auto">{timeAgo}</span>
      </div>
    </div>
  )
}
