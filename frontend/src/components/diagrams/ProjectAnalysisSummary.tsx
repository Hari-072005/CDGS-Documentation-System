import { useState } from 'react'

interface ProjectEvidence {
  file: string
  finding: string
  category: 'frontend' | 'backend' | 'database' | 'auth' | 'deployment' | 'config'
}

interface ProjectModel {
  projectName: string
  projectType: string
  description: string
  technologies: {
    languages: { name: string; count: number }[]
    primaryLanguage: string
    frameworks: string[]
    libraries: string[]
    databases: string[]
    authMethods: string[]
    tools: string[]
  }
  frontend: {
    framework: string
    pages: string[]
    components: string[]
  }
  backend: {
    controllers: { name: string; file: string; endpoints: string[] }[]
    services: { name: string; file: string; methods: string[] }[]
    routes: { path: string; method: string; handler: string }[]
  }
  database: {
    engine: string
    tables: { name: string; columns: string[] }[]
  }
  evidence: ProjectEvidence[]
  uncertainOrMissing: string[]
  analyzedAt: string
}

interface ProjectAnalysisSummaryProps {
  projectModel: ProjectModel | null
  loading: boolean
  onReanalyze: () => void
  selectedRepoName: string
}

export default function ProjectAnalysisSummary({
  projectModel,
  loading,
  onReanalyze,
  selectedRepoName,
}: ProjectAnalysisSummaryProps) {
  const [isExpanded, setIsExpanded] = useState(true)
  const [activeTab, setActiveTab] = useState<'overview' | 'evidence' | 'components' | 'missing'>('overview')

  if (loading) {
    return (
      <div className="glass-card p-6 border border-brand-500/30 rounded-2xl animate-pulse space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-brand-500/20 animate-spin" />
            <div className="h-4 w-48 bg-slate-800 rounded" />
          </div>
          <div className="h-6 w-24 bg-slate-800 rounded-full" />
        </div>
        <div className="h-3 w-3/4 bg-slate-800/80 rounded" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="h-16 bg-slate-900 rounded-xl" />
          <div className="h-16 bg-slate-900 rounded-xl" />
          <div className="h-16 bg-slate-900 rounded-xl" />
          <div className="h-16 bg-slate-900 rounded-xl" />
        </div>
      </div>
    )
  }

  if (!projectModel) {
    return (
      <div className="glass-card p-5 border border-white/10 rounded-2xl flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center font-mono">
            🔍
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-200">
              Repository Evidence Not Analyzed Yet {selectedRepoName ? `(${selectedRepoName})` : ''}
            </h3>
            <p className="text-xs text-slate-400">
              Run AST repository analysis to ground all diagrams in actual source code and schema files.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onReanalyze}
          className="btn-primary text-xs py-2 px-4 flex items-center gap-2 shadow-md shadow-brand-500/20"
        >
          <span>⚡</span>
          <span>Analyze Repository</span>
        </button>
      </div>
    )
  }

  return (
    <div className="glass-card border border-brand-500/20 rounded-2xl overflow-hidden shadow-xl transition-all">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-brand-950/40 to-slate-900/60">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-brand-500/20 text-emerald-300 border border-emerald-500/30 flex items-center justify-center text-xl">
            ✓
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                {projectModel.projectName}
              </h2>
              {selectedRepoName && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 font-mono">
                  {selectedRepoName}
                </span>
              )}
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                Verified Repository Evidence
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 max-w-2xl line-clamp-1">
              {projectModel.projectType} — {projectModel.description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReanalyze}
            className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5 hover:border-brand-500/50"
            title="Re-scan repository and update AST analysis"
          >
            <span>🔄</span>
            <span>Re-analyze</span>
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1.5 text-slate-400 hover:text-slate-200 rounded-lg bg-white/5 hover:bg-white/10 text-xs transition-colors"
          >
            {isExpanded ? '▲ Collapse' : '▼ View Evidence'}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-5 space-y-4">
          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-slate-900/70 border border-slate-800 rounded-xl text-center">
              <span className="text-[10px] uppercase font-mono tracking-wider text-slate-500">Frameworks</span>
              <p className="text-sm font-bold text-indigo-300 mt-0.5 truncate">
                {projectModel.technologies.frameworks.join(', ') || 'Standard'}
              </p>
            </div>
            <div className="p-3 bg-slate-900/70 border border-slate-800 rounded-xl text-center">
              <span className="text-[10px] uppercase font-mono tracking-wider text-slate-500">Backend API</span>
              <p className="text-sm font-bold text-emerald-300 mt-0.5">
                {projectModel.backend.controllers.length} Controllers / {projectModel.backend.routes.length} Routes
              </p>
            </div>
            <div className="p-3 bg-slate-900/70 border border-slate-800 rounded-xl text-center">
              <span className="text-[10px] uppercase font-mono tracking-wider text-slate-500">Database Tables</span>
              <p className="text-sm font-bold text-amber-300 mt-0.5">
                {projectModel.database.tables.length} Verified Tables
              </p>
            </div>
            <div className="p-3 bg-slate-900/70 border border-slate-800 rounded-xl text-center">
              <span className="text-[10px] uppercase font-mono tracking-wider text-slate-500">Evidence Files</span>
              <p className="text-sm font-bold text-cyan-300 mt-0.5">
                {projectModel.evidence.length} Source Traces
              </p>
            </div>
          </div>

          {/* Sub-Tabs: Overview | Traceable Evidence | Components | Uncertain */}
          <div className="flex border-b border-slate-800 gap-4 text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`pb-2 border-b-2 transition-colors ${
                activeTab === 'overview'
                  ? 'border-brand-500 text-brand-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Technology Stack
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('evidence')}
              className={`pb-2 border-b-2 transition-colors flex items-center gap-1.5 ${
                activeTab === 'evidence'
                  ? 'border-brand-500 text-brand-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Traceable Evidence</span>
              <span className="px-1.5 py-0.2 rounded-full bg-brand-500/20 text-[10px]">
                {projectModel.evidence.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('components')}
              className={`pb-2 border-b-2 transition-colors ${
                activeTab === 'components'
                  ? 'border-brand-500 text-brand-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Identified Modules & DB
            </button>
            {projectModel.uncertainOrMissing.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('missing')}
                className={`pb-2 border-b-2 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'missing'
                    ? 'border-amber-500 text-amber-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>Missing / Unverified</span>
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 text-[10px]">
                  {projectModel.uncertainOrMissing.length}
                </span>
              </button>
            )}
          </div>

          {/* Tab Content */}
          {activeTab === 'overview' && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-2 items-center">
                <span className="text-slate-400 font-mono">Languages:</span>
                {projectModel.technologies.languages.slice(0, 5).map((l) => (
                  <span key={l.name} className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-mono border border-slate-700">
                    {l.name} ({l.count} files)
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <span className="text-slate-400 font-mono">Frameworks:</span>
                {projectModel.technologies.frameworks.map((f) => (
                  <span key={f} className="px-2 py-0.5 rounded bg-brand-500/15 text-brand-300 font-mono border border-brand-500/30">
                    {f}
                  </span>
                ))}
                {projectModel.technologies.databases.map((db) => (
                  <span key={db} className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono border border-emerald-500/30">
                    {db}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <span className="text-slate-400 font-mono">Libraries:</span>
                {projectModel.technologies.libraries.slice(0, 8).map((lib) => (
                  <span key={lib} className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                    {lib}
                  </span>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'evidence' && (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {projectModel.evidence.map((ev, idx) => (
                <div key={idx} className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800/80 flex items-start justify-between text-xs gap-3">
                  <div className="space-y-0.5">
                    <span className="font-mono text-[11px] text-brand-300 font-medium">
                      📁 {ev.file}
                    </span>
                    <p className="text-[11px] text-slate-300">{ev.finding}</p>
                  </div>
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                    {ev.category}
                  </span>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'components' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-h-48 overflow-y-auto">
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                <h4 className="font-semibold text-slate-200">Controllers & Handlers</h4>
                <ul className="space-y-1 text-slate-400 font-mono text-[11px]">
                  {projectModel.backend.controllers.slice(0, 6).map((c) => (
                    <li key={c.name} className="truncate">
                      • {c.name} <span className="text-slate-500">({c.endpoints.length} endpoints)</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                <h4 className="font-semibold text-slate-200">Database Tables</h4>
                <ul className="space-y-1 text-slate-400 font-mono text-[11px]">
                  {projectModel.database.tables.slice(0, 6).map((t) => (
                    <li key={t.name} className="truncate">
                      • <span className="text-emerald-300">{t.name}</span> ({t.columns.length} columns)
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {activeTab === 'missing' && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl space-y-1 text-xs text-amber-200">
              <p className="font-medium text-amber-300">⚠️ Unverified & Absent Components (Not Invented)</p>
              <ul className="list-disc list-inside space-y-1 text-[11px] text-amber-300/80">
                {projectModel.uncertainOrMissing.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
