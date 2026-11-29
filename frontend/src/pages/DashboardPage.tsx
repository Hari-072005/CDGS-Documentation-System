import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuthStore } from '../store/authStore'
import type { Repository } from '../components/RepositoryCard'
import PipelineRunsTable from '../components/PipelineRunsTable'
import HardwareIntegrationPanel from '../components/HardwareIntegrationPanel'

interface StatsData {
  connectedRepos: number
  githubRepos: number | null
}

/**
 * DashboardPage — /dashboard (protected)
 * Developer cockpit overview inspired by Linear and Vercel.
 */
export default function DashboardPage() {
  const { user } = useAuthStore()
  const [stats, setStats] = useState<StatsData>({ connectedRepos: 0, githubRepos: null })
  const [loadingConnected, setLoadingConnected] = useState(true)
  const [loadingGitHub, setLoadingGitHub] = useState(true)

  useEffect(() => {
    api
      .get<{ success: boolean; data: { repositories: Repository[]; count: number } }>(
        '/repositories',
      )
      .then((res) => setStats((prev) => ({ ...prev, connectedRepos: res.data.data.count })))
      .catch(() => setStats((prev) => ({ ...prev, connectedRepos: 0 })))
      .finally(() => setLoadingConnected(false))

    api
      .get<{ success: boolean; data: { repos: { id: number }[] } }>('/github/repos')
      .then((res) => setStats((prev) => ({ ...prev, githubRepos: res.data.data.repos.length })))
      .catch(() => setStats((prev) => ({ ...prev, githubRepos: 0 })))
      .finally(() => setLoadingGitHub(false))
  }, [])

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 animate-slide-up space-y-8">
      {/* Cockpit Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Developer Cockpit
            </h1>
            <span className="badge-emerald">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Operational
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
            Connected GitHub repositories, AST analysis pipelines, and documentation snapshots for{' '}
            <span className="text-slate-200 font-medium">
              {user?.githubName ?? user?.githubLogin ?? 'Developer'}
            </span>.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to="/repositories"
            id="cockpit-import-repo"
            className="btn-primary"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <path d="M8 2V14M2 8H14" />
            </svg>
            Import Repository
          </Link>
          <a
            href="/api/v1/docs"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
          >
            <span>API Docs</span>
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 12L12 4M12 4H6M12 4V10" />
            </svg>
          </a>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Connected Repos */}
        <div className="card-interactive p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">Connected Repositories</span>
            <div className="w-8 h-8 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-400">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold font-mono tracking-tight text-white mb-1 tabular-numbers">
              {loadingConnected ? '…' : stats.connectedRepos}
            </p>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Grounded in CDGS</span>
              <Link to="/repositories" className="text-brand-300 hover:text-brand-200 font-medium transition-colors">
                Manage →
              </Link>
            </div>
          </div>
        </div>

        {/* GitHub Total Repos */}
        <div className="card-interactive p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">GitHub Repositories</span>
            <div className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-center text-slate-300">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z" />
              </svg>
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold font-mono tracking-tight text-white mb-1 tabular-numbers">
              {loadingGitHub ? '…' : (stats.githubRepos ?? 0)}
            </p>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Available on GitHub</span>
              <Link to="/repositories" className="text-brand-300 hover:text-brand-200 font-medium transition-colors">
                Import new →
              </Link>
            </div>
          </div>
        </div>

        {/* Verification Engine */}
        <div className="card-interactive p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">AST Analysis Engine</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold font-mono tracking-tight text-emerald-400 mb-1">
              Active
            </p>
            <p className="text-xs text-slate-400">Tree-sitter static parsing</p>
          </div>
        </div>

        {/* Export Formats */}
        <div className="card-interactive p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400">Export Engine</span>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
              </svg>
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold font-mono tracking-tight text-white mb-1">
              PDF & DOCX
            </p>
            <p className="text-xs text-slate-400">Vector SVG diagrams included</p>
          </div>
        </div>
      </div>

      {/* Hardware Integration Section – ESP32 Microcontroller */}
      <HardwareIntegrationPanel />

      {/* Pipeline Runs Table Dashboard */}
      <PipelineRunsTable />

      {/* Quick Developer Actions */}
      <div className="glass-card p-6">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">
          Quick Workflows
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Link
            to="/repositories"
            id="dashboard-manage-repos"
            className="p-4 rounded-xl border border-white/[0.06] bg-surface-subtle
                       hover:border-white/20 hover:bg-surface-card transition-all group"
          >
            <div className="flex items-center gap-3 mb-2">
              <div className="w-8 h-8 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-400 group-hover:bg-brand-500/20 transition-colors">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-100 group-hover:text-white transition-colors">
                Manage Repositories
              </p>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Connect new repositories, inspect files, and trigger automated documentation runs.
            </p>
          </Link>

          <Link
            to="/repositories"
            id="dashboard-diagram-workbench"
            className="p-4 rounded-xl border border-white/[0.06] bg-surface-subtle
                       hover:border-white/20 hover:bg-surface-card transition-all group"
          >
            <div className="flex items-center gap-3 mb-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 group-hover:bg-indigo-500/20 transition-colors">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-100 group-hover:text-white transition-colors">
                Repository Workbench
              </p>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Inspect AST files, trigger pipeline runs, and review grounded Mermaid diagrams.
            </p>
          </Link>

          <Link
            to="/profile"
            id="dashboard-profile"
            className="p-4 rounded-xl border border-white/[0.06] bg-surface-subtle
                       hover:border-white/20 hover:bg-surface-card transition-all group"
          >
            <div className="flex items-center gap-3 mb-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500/20 transition-colors">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-100 group-hover:text-white transition-colors">
                Account & Security
              </p>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Inspect GitHub OAuth session, token encryption status, and account settings.
            </p>
          </Link>
        </div>
      </div>
    </div>
  )
}
