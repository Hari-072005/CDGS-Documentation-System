import { useState } from 'react'

export interface SavedDiagram {
  id: string
  name: string
  description?: string
  diagram_type: string
  mermaid_code: string
  created_at: string
  updated_at: string
}

interface SavedDiagramsModalProps {
  isOpen: boolean
  onClose: () => void
  diagrams: SavedDiagram[]
  activeDiagramId: string | null
  onSelectDiagram: (diagram: SavedDiagram) => void
  onDeleteDiagram: (id: string) => Promise<void>
  onDuplicateDiagram: (id: string) => Promise<void>
  isLoading: boolean
}

export default function SavedDiagramsModal({
  isOpen,
  onClose,
  diagrams,
  activeDiagramId,
  onSelectDiagram,
  onDeleteDiagram,
  onDuplicateDiagram,
  isLoading,
}: SavedDiagramsModalProps) {
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('ALL')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)

  if (!isOpen) return null

  const filtered = diagrams.filter((d) => {
    const matchesSearch =
      d.name.toLowerCase().includes(search.toLowerCase()) ||
      (d.description || '').toLowerCase().includes(search.toLowerCase())
    const matchesType = filterType === 'ALL' || d.diagram_type === filterType
    return matchesSearch && matchesType
  })

  const uniqueTypes = Array.from(new Set(diagrams.map((d) => d.diagram_type)))

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!window.confirm('Are you sure you want to delete this diagram?')) return
    setDeletingId(id)
    try {
      await onDeleteDiagram(id)
    } finally {
      setDeletingId(null)
    }
  }

  const handleDuplicate = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setDuplicatingId(id)
    try {
      await onDuplicateDiagram(id)
    } finally {
      setDuplicatingId(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-md animate-fade-in">
      <div className="w-full max-w-3xl bg-surface-100 rounded-3xl border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-white/8 bg-surface-50/50">
          <div>
            <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2.5">
              <span>Saved Diagrams</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-brand-500/20 text-brand-300 font-mono">
                {diagrams.length}
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Browse, reopen, duplicate, or delete diagrams stored in your CDGS account.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Filters */}
        <div className="p-4 sm:px-6 border-b border-white/8 bg-surface-200/40 flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <input
              type="text"
              placeholder="Search diagrams by name or keywords..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-black/30 border border-white/10 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 transition-colors"
            />
            <span className="absolute left-3 top-2.5 text-slate-500 text-sm">🔍</span>
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="w-full sm:w-auto px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-brand-500 transition-colors"
          >
            <option value="ALL">All Types ({diagrams.length})</option>
            {uniqueTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
          {isLoading ? (
            <div className="py-16 text-center text-slate-400 animate-pulse">
              Loading saved diagrams...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-slate-500">
              <div className="w-12 h-12 mx-auto mb-2 text-3xl">📁</div>
              <p className="text-sm font-medium text-slate-400">
                {diagrams.length === 0 ? 'No diagrams saved yet' : 'No diagrams matched your search'}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                {diagrams.length === 0
                  ? 'Click "Save Diagram" in the editor to store your diagrams.'
                  : 'Try adjusting your search query or filter.'}
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const isActive = item.id === activeDiagramId
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    onSelectDiagram(item)
                    onClose()
                  }}
                  className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 group ${
                    isActive
                      ? 'bg-brand-600/15 border-brand-500/40 shadow-lg shadow-brand-900/20'
                      : 'bg-white/3 border-white/8 hover:bg-white/6 hover:border-white/15'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="font-semibold text-slate-100 text-sm group-hover:text-brand-300 transition-colors truncate">
                        {item.name}
                      </h4>
                      {isActive && (
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-300 border border-brand-500/30">
                          Active
                        </span>
                      )}
                    </div>
                    {item.description && (
                      <p className="text-xs text-slate-400 line-clamp-1 mb-2">
                        {item.description}
                      </p>
                    )}
                    <div className="flex items-center gap-3 text-[11px] text-slate-500">
                      <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/5 text-slate-300 font-mono">
                        {item.diagram_type}
                      </span>
                      <span>Updated {new Date(item.updated_at).toLocaleDateString()}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => handleDuplicate(item.id, e)}
                      disabled={duplicatingId === item.id}
                      title="Duplicate diagram"
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/5 text-xs font-medium transition-colors"
                    >
                      {duplicatingId === item.id ? 'Copying...' : 'Duplicate'}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleDelete(item.id, e)}
                      disabled={deletingId === item.id}
                      title="Delete diagram"
                      className="px-3 py-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 border border-red-500/20 text-xs font-medium transition-colors"
                    >
                      {deletingId === item.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-white/8 bg-surface-50/50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-sm font-medium transition-colors border border-white/10"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
