import { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import { api, getErrorMessage } from '../../lib/api'
import MermaidRenderer from './MermaidRenderer'

export interface DiagramOptionItem {
  id: string
  name: string
  category: string
  description: string
  available: boolean
  unavailableReason?: string
  evidence: string
  evidenceFiles: string[]
  aiRecommended: boolean
  aiRecommendationReason: string
  targetDocument: string
  sectionName: string
  previewMermaid: string | null
}

export interface DiagramOptionsResponse {
  projectName: string
  projectType: string
  primaryLanguage: string
  diagrams: DiagramOptionItem[]
}

export type DiagramSelectionMode = 'ai_recommended' | 'custom' | 'all_applicable'

interface PipelineDiagramSelectorModalProps {
  isOpen: boolean
  onClose: () => void
  repositoryId: string
  repositoryName: string
  commitSha?: string
  onConfirmBuild: (
    commitSha?: string,
    diagramOptions?: {
      mode: DiagramSelectionMode
      selectedDiagramTypes: string[]
    },
  ) => Promise<void>
}

export default function PipelineDiagramSelectorModal({
  isOpen,
  onClose,
  repositoryId,
  repositoryName,
  commitSha,
  onConfirmBuild,
}: PipelineDiagramSelectorModalProps) {
  const [loading, setLoading] = useState<boolean>(true)
  const [data, setData] = useState<DiagramOptionsResponse | null>(null)
  const [mode, setMode] = useState<DiagramSelectionMode>('ai_recommended')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [expandedPreviewId, setExpandedPreviewId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState<boolean>(false)

  // Fetch repository diagram options
  useEffect(() => {
    if (!isOpen || !repositoryId) return

    let isMounted = true
    setLoading(true)
    setExpandedPreviewId(null)

    api
      .get<{ success: boolean; data: DiagramOptionsResponse }>(
        `/repositories/${repositoryId}/diagram-options`,
      )
      .then((res) => {
        if (!isMounted) return
        const resData = res.data.data
        setData(resData)

        // Default mode is AI Recommended: select all available diagrams that are AI recommended
        const initialSelected = new Set<string>()
        resData.diagrams.forEach((d) => {
          if (d.available && d.aiRecommended) {
            initialSelected.add(d.id)
          }
        })
        // Fallback: if none were AI recommended, select all available
        if (initialSelected.size === 0) {
          resData.diagrams.forEach((d) => {
            if (d.available) initialSelected.add(d.id)
          })
        }
        setSelectedIds(initialSelected)
      })
      .catch((err: unknown) => {
        if (!isMounted) return
        toast.error(getErrorMessage(err, 'Failed to analyze repository diagram options.'))
      })
      .finally(() => {
        if (isMounted) setLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [isOpen, repositoryId])

  // Handle switching modes
  const handleModeChange = (newMode: DiagramSelectionMode) => {
    setMode(newMode)
    if (!data) return

    if (newMode === 'ai_recommended') {
      const next = new Set<string>()
      data.diagrams.forEach((d) => {
        if (d.available && d.aiRecommended) {
          next.add(d.id)
        }
      })
      setSelectedIds(next)
    } else if (newMode === 'all_applicable') {
      const next = new Set<string>()
      data.diagrams.forEach((d) => {
        if (d.available) {
          next.add(d.id)
        }
      })
      setSelectedIds(next)
    }
  }

  const toggleDiagramSelection = (id: string, available: boolean) => {
    if (!available) return
    setMode('custom')
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const handleSelectAllAvailable = () => {
    if (!data) return
    setMode('custom')
    const all = new Set<string>()
    data.diagrams.forEach((d) => {
      if (d.available) all.add(d.id)
    })
    setSelectedIds(all)
  }

  const handleDeselectAll = () => {
    setMode('custom')
    setSelectedIds(new Set())
  }

  const handleStartBuild = async () => {
    if (selectedIds.size === 0) {
      toast.error('Please select at least one diagram type to include in the documentation build.')
      return
    }

    if (!data) return

    const selectedDiagramTypes = data.diagrams
      .filter((d) => d.available && selectedIds.has(d.id))
      .map((d) => d.name)

    setSubmitting(true)
    try {
      await onConfirmBuild(commitSha, {
        mode,
        selectedDiagramTypes,
      })
      onClose()
    } catch {
      // handled in caller
    } finally {
      setSubmitting(false)
    }
  }

  if (!isOpen) return null

  const availableCount = data?.diagrams.filter((d) => d.available).length || 0
  const selectedCount = selectedIds.size

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="diagram-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in overflow-y-auto"
    >
      <div className="relative w-full max-w-4xl bg-surface-card border border-white/10 rounded-2xl shadow-elevated overflow-hidden flex flex-col max-h-[90vh] my-auto animate-slide-up">
        {/* Modal Header */}
        <div className="p-5 sm:p-6 border-b border-white/[0.08] bg-surface-subtle flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 mb-1.5">
              <div className="w-7 h-7 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-400">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M3 9h18" />
                  <path d="M9 21V9" />
                </svg>
              </div>
              <h2 id="diagram-modal-title" className="text-lg sm:text-xl font-bold text-white tracking-tight">
                Diagram Selection & Pipeline Configuration
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Verify and approve which architectural models to generate and compile into your documentation build.
            </p>

            {data && (
              <div className="flex flex-wrap items-center gap-2 mt-3 pt-2.5 border-t border-white/[0.06]">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-surface-card text-slate-200 border border-white/10">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                  </svg>
                  <span className="font-semibold text-white">{repositoryName}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-brand-500/10 text-brand-300 border border-brand-500/20">
                  {data.projectType}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                  {data.primaryLanguage}
                </span>
                {commitSha && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono bg-purple-500/10 text-purple-300 border border-purple-500/20">
                    Commit: {commitSha.slice(0, 7)}
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors disabled:opacity-50"
            title="Close dialog"
            aria-label="Close dialog"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Selection Strategy Control */}
        <div className="p-4 sm:p-5 bg-surface-card border-b border-white/[0.06] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Selection Strategy
            </span>
            <div className="inline-flex p-1 bg-surface-subtle rounded-xl border border-white/[0.08] w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleModeChange('ai_recommended')}
                className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center justify-center gap-1.5 ${
                  mode === 'ai_recommended'
                    ? 'bg-brand-600 text-white shadow-subtle border border-brand-400/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
                </svg>
                <span>AI Recommended</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('custom')}
                className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center justify-center gap-1.5 ${
                  mode === 'custom'
                    ? 'bg-brand-600 text-white shadow-subtle border border-brand-400/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                <span>Custom Selection</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('all_applicable')}
                className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center justify-center gap-1.5 ${
                  mode === 'all_applicable'
                    ? 'bg-brand-600 text-white shadow-subtle border border-brand-400/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                  <line x1="12" y1="22.08" x2="12" y2="12" />
                </svg>
                <span>All Supported</span>
              </button>
            </div>
          </div>

          <div className="text-xs text-slate-300 bg-surface-subtle p-3 rounded-lg border border-white/[0.06] flex items-start gap-2.5">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="text-brand-400 shrink-0 mt-0.5" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            {mode === 'ai_recommended' && (
              <span className="leading-relaxed">
                <strong className="text-white">AI Recommended Strategy:</strong> Automatically inspects repository evidence to recommend verified architectural, sequence, and component diagrams with grounding rationale.
              </span>
            )}
            {mode === 'custom' && (
              <span className="leading-relaxed">
                <strong className="text-white">Custom Selection Strategy:</strong> Full manual control. Check or uncheck individual diagram models below. Unselected diagrams will not be built.
              </span>
            )}
            {mode === 'all_applicable' && (
              <span className="leading-relaxed">
                <strong className="text-white">All Supported Strategy:</strong> Selects all diagram types verified by real code evidence across this repository.
              </span>
            )}
          </div>
        </div>

        {/* Modal Body / Diagram List */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1 bg-surface">
          {loading ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">Analyzing repository codebase…</p>
                <p className="text-xs text-slate-400">
                  Inspecting manifests, database models, API controllers, and container definitions.
                </p>
              </div>
            </div>
          ) : !data || data.diagrams.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              No diagram analysis data could be retrieved for this repository.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                <span>
                  Supported Diagram Types ({availableCount} of {data.diagrams.length})
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleSelectAllAvailable}
                    className="text-brand-300 hover:text-brand-200 font-medium transition-colors"
                  >
                    Select All Supported
                  </button>
                  <span className="text-slate-600">|</span>
                  <button
                    type="button"
                    onClick={handleDeselectAll}
                    className="text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {data.diagrams.map((diag) => {
                const isSelected = selectedIds.has(diag.id)
                const isPreviewOpen = expandedPreviewId === diag.id

                return (
                  <div
                    key={diag.id}
                    className={`rounded-xl border transition-all duration-150 overflow-hidden ${
                      !diag.available
                        ? 'border-white/[0.04] bg-surface-subtle/50 opacity-60'
                        : isSelected
                        ? 'border-brand-500/40 bg-surface-card shadow-subtle'
                        : 'border-white/[0.06] bg-surface-subtle hover:border-white/10'
                    }`}
                  >
                    <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start gap-4">
                      {/* Checkbox */}
                      <div className="pt-0.5 shrink-0">
                        <input
                          type="checkbox"
                          id={`diagram-check-${diag.id}`}
                          disabled={!diag.available || submitting}
                          checked={isSelected}
                          onChange={() => toggleDiagramSelection(diag.id, diag.available)}
                          className="w-4 h-4 rounded border-white/20 bg-surface-subtle text-brand-600 focus:ring-brand-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                        />
                      </div>

                      {/* Content details */}
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <label
                              htmlFor={`diagram-check-${diag.id}`}
                              className={`text-sm sm:text-base font-semibold cursor-pointer ${
                                diag.available ? 'text-white' : 'text-slate-400'
                              }`}
                            >
                              {diag.name}
                            </label>

                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full uppercase tracking-wider font-semibold bg-white/[0.04] text-slate-300 border border-white/5">
                              {diag.category}
                            </span>

                            {diag.aiRecommended && diag.available && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-300 border border-brand-500/20">
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                </svg>
                                AI Recommended
                              </span>
                            )}
                          </div>

                          {/* Target document pill */}
                          <span className="text-[11px] font-mono text-slate-400 bg-surface-subtle px-2 py-0.5 rounded border border-white/5">
                            {diag.targetDocument}
                          </span>
                        </div>

                        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                          {diag.description}
                        </p>

                        {/* Evidence & Status Row */}
                        <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                          {diag.available ? (
                            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              Available: {diag.evidence}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                              Unavailable: {diag.unavailableReason}
                            </span>
                          )}

                          {diag.evidenceFiles.length > 0 && (
                            <span className="text-slate-400 text-[11px] font-mono">
                              ({diag.evidenceFiles.join(', ')})
                            </span>
                          )}
                        </div>

                        {/* AI Recommendation Reason */}
                        {diag.aiRecommended && diag.available && (
                          <div className="mt-2 text-xs text-brand-200 bg-brand-500/10 border border-brand-500/20 p-2.5 rounded-lg flex items-start gap-2">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="text-brand-300 shrink-0 mt-0.5" aria-hidden="true">
                              <line x1="9" y1="18" x2="15" y2="18" />
                              <line x1="10" y1="22" x2="14" y2="22" />
                              <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14" />
                            </svg>
                            <span className="leading-relaxed">{diag.aiRecommendationReason}</span>
                          </div>
                        )}
                      </div>

                      {/* Action buttons (Preview) */}
                      {diag.available && diag.previewMermaid && (
                        <div className="shrink-0 sm:self-center">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPreviewId((current) => (current === diag.id ? null : diag.id))
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 ${
                              isPreviewOpen
                                ? 'bg-brand-500/20 text-brand-300 border-brand-500/40'
                                : 'bg-surface-card text-slate-300 border-white/10 hover:bg-surface-50'
                            }`}
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                            <span>{isPreviewOpen ? 'Hide Preview' : 'Preview'}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Expandable Mermaid Preview Drawer */}
                    {isPreviewOpen && diag.previewMermaid && (
                      <div className="border-t border-brand-500/20 bg-surface-subtle p-4 space-y-3 animate-fade-in">
                        <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-200 font-mono">
                              Figure Preview: {diag.name}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              Section: {diag.sectionName}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleDiagramSelection(diag.id, diag.available)}
                            className={`text-xs px-2.5 py-1 rounded font-medium transition-colors ${
                              isSelected
                                ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                                : 'bg-surface-card text-slate-300 hover:bg-surface-50 border border-white/10'
                            }`}
                          >
                            {isSelected ? '✓ Included in Build (Click to Omit)' : '+ Add to Build'}
                          </button>
                        </div>
                        <div className="p-3 bg-surface-card rounded-xl border border-white/10 max-h-[360px] overflow-auto">
                          <MermaidRenderer code={diag.previewMermaid} />
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 sm:p-5 border-t border-white/[0.08] bg-surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-300">
            <span className="inline-block w-2 h-2 rounded-full bg-brand-400" />
            <span>
              <strong className="text-white">{selectedCount}</strong> diagram{selectedCount === 1 ? '' : 's'} selected for this documentation version
            </span>
            {data && data.diagrams.length > selectedCount && (
              <span className="text-slate-400">
                ({data.diagrams.length - selectedCount} omitted)
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn-ghost"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleStartBuild()}
              disabled={submitting || selectedCount === 0 || loading}
              className="btn-primary px-5 py-2 text-sm font-semibold"
            >
              {submitting ? (
                <>
                  <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  Starting Documentation Build…
                </>
              ) : (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                  Build Docs with {selectedCount} Diagram{selectedCount === 1 ? '' : 's'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
