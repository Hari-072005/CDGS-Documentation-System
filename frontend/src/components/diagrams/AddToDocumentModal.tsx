import { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import { api, getErrorMessage } from '../../lib/api'
import MermaidRenderer from './MermaidRenderer'

interface RepositoryOption {
  id: string
  name: string
  full_name: string
}

interface DocumentOption {
  id: string
  file_path: string
  title: string
  doc_type: string
  content: string
}

interface AddToDocumentModalProps {
  isOpen: boolean
  onClose: () => void
  diagramName: string
  diagramDescription: string
  mermaidCode: string
  currentDiagramId: string | null
  initialRepoId?: string | null
  onInserted?: (doc: any) => void
}

export default function AddToDocumentModal({
  isOpen,
  onClose,
  diagramName,
  diagramDescription,
  mermaidCode,
  currentDiagramId,
  initialRepoId,
  onInserted,
}: AddToDocumentModalProps) {
  const [repositories, setRepositories] = useState<RepositoryOption[]>([])
  const [selectedRepoId, setSelectedRepoId] = useState<string>('')
  const [loadingRepos, setLoadingRepos] = useState(false)

  const [documents, setDocuments] = useState<DocumentOption[]>([])
  const [selectedDocId, setSelectedDocId] = useState<string>('')
  const [loadingDocs, setLoadingDocs] = useState(false)

  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [newFilePath, setNewFilePath] = useState('docs/system-architecture.md')
  const [newDocTitle, setNewDocTitle] = useState('System Architecture & Diagrams')

  const [sectionPlacement, setSectionPlacement] = useState<'append' | 'top' | string>('append')
  const [figureNumber, setFigureNumber] = useState('Figure 1')
  const [figureCaption, setFigureCaption] = useState(diagramDescription || `${diagramName} System Diagram`)
  const [isInserting, setIsInserting] = useState(false)

  // Fetch repositories
  useEffect(() => {
    if (!isOpen) return
    setLoadingRepos(true)
    api
      .get<{ success: boolean; data: { repositories: RepositoryOption[] } }>('/repositories')
      .then((res) => {
        const repos = res.data.data.repositories || []
        setRepositories(repos)
        if (repos.length > 0) {
          const target = initialRepoId && repos.some((r) => r.id === initialRepoId) ? initialRepoId : repos[0].id
          setSelectedRepoId(target)
        }
      })
      .catch((err) => {
        toast.error(getErrorMessage(err, 'Failed to load repositories'))
      })
      .finally(() => setLoadingRepos(false))
  }, [isOpen, initialRepoId])

  // Fetch documents for selected repository
  useEffect(() => {
    if (!selectedRepoId || !isOpen) return
    setLoadingDocs(true)
    api
      .get<{ success: boolean; data: { documents: DocumentOption[] } }>(`/repositories/${selectedRepoId}/docs/latest`)
      .then((res) => {
        const docs = res.data.data.documents || []
        setDocuments(docs)
        if (docs.length > 0) {
          setSelectedDocId(docs[0].id)
          setMode('existing')
        } else {
          setMode('new')
        }
      })
      .catch(() => {
        setDocuments([])
        setMode('new')
      })
      .finally(() => setLoadingDocs(false))
  }, [selectedRepoId, isOpen])

  if (!isOpen) return null

  // Extract sections/headings from selected document
  const selectedDoc = documents.find((d) => d.id === selectedDocId)
  const docHeadings: string[] = []
  if (selectedDoc && selectedDoc.content) {
    const headingMatches = Array.from(selectedDoc.content.matchAll(/^(?:##|###)\s+(.*$)/gm))
    headingMatches.forEach((m) => docHeadings.push(m[1].trim()))
  }

  const handleConfirmInsert = async () => {
    if (!selectedRepoId) {
      toast.error('Please select a target repository')
      return
    }
    if (mode === 'existing' && !selectedDocId) {
      toast.error('Please select an existing document to insert into')
      return
    }
    if (mode === 'new' && !newFilePath.trim()) {
      toast.error('Please specify a file path for the new document')
      return
    }

    setIsInserting(true)
    try {
      const res = await api.post<{
        success: boolean
        message: string
        data: { document: any; diagram: any }
      }>('/diagrams/insert-to-doc', {
        repository_id: selectedRepoId,
        document_id: mode === 'existing' ? selectedDocId : undefined,
        new_file_path: mode === 'new' ? newFilePath.trim() : undefined,
        title: mode === 'new' ? newDocTitle.trim() : undefined,
        section: sectionPlacement,
        diagram_title: diagramName,
        mermaid_code: mermaidCode,
        caption: figureCaption,
        figure_number: figureNumber,
        diagram_id: currentDiagramId || undefined,
      })

      toast.success(res.data.message || 'Diagram inserted into documentation successfully!')
      if (onInserted) {
        onInserted(res.data.data.document)
      }
      onClose()
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to insert diagram into documentation'))
    } finally {
      setIsInserting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-3xl glass-card border border-white/10 rounded-2xl p-6 sm:p-8 max-h-[90vh] overflow-y-auto space-y-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-500/20 text-brand-300 flex items-center justify-center text-xl font-bold border border-brand-500/30">
              📑
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-100">Add Diagram to Documentation</h2>
              <p className="text-xs text-slate-400">
                Embed this verified diagram into a project document with figure captions and persistent tracking.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/5 flex items-center justify-center text-lg transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Target Repository Selection */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
            1. Target Repository
          </label>
          {loadingRepos ? (
            <div className="text-xs text-slate-400 animate-pulse">Loading repositories...</div>
          ) : repositories.length === 0 ? (
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-300">
              No repositories connected yet. Please import a repository in Repositories first.
            </div>
          ) : (
            <select
              value={selectedRepoId}
              onChange={(e) => setSelectedRepoId(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-brand-500 font-mono"
            >
              {repositories.map((repo) => (
                <option key={repo.id} value={repo.id}>
                  {repo.full_name || repo.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Target Document Selection (Existing vs New) */}
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
            2. Target Document
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('existing')}
              disabled={documents.length === 0}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-medium border transition-all ${mode === 'existing'
                  ? 'bg-brand-500/20 text-brand-300 border-brand-500/50 shadow-sm'
                  : 'glass-card border-white/5 text-slate-400 hover:text-slate-200 disabled:opacity-40'
                }`}
            >
              📄 Choose Existing Document ({documents.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-medium border transition-all ${mode === 'new'
                  ? 'bg-brand-500/20 text-brand-300 border-brand-500/50 shadow-sm'
                  : 'glass-card border-white/5 text-slate-400 hover:text-slate-200'
                }`}
            >
              ✨ Create New Document
            </button>
          </div>

          {mode === 'existing' ? (
            loadingDocs ? (
              <div className="text-xs text-slate-400 animate-pulse">Loading documents...</div>
            ) : documents.length === 0 ? (
              <div className="p-3 bg-slate-900/60 border border-slate-800 rounded-xl text-xs text-slate-400">
                No generated documentation found for this repository. Please switch to "Create New Document".
              </div>
            ) : (
              <select
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-brand-500 font-mono"
              >
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    [{doc.doc_type.toUpperCase()}] {doc.title || doc.file_path} ({doc.file_path})
                  </option>
                ))}
              </select>
            )
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">File Path in Repo</label>
                <input
                  type="text"
                  value={newFilePath}
                  onChange={(e) => setNewFilePath(e.target.value)}
                  placeholder="docs/architecture.md"
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-brand-500 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Document Title</label>
                <input
                  type="text"
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="System Architecture"
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* Section Placement & Figure Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          {mode === 'existing' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Section Placement</label>
              <select
                value={sectionPlacement}
                onChange={(e) => setSectionPlacement(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-brand-500 font-mono"
              >
                <option value="append">⬇ Append to End of Document</option>
                <option value="top">⬆ Insert at Beginning of Document</option>
                {docHeadings.map((h, i) => (
                  <option key={i} value={h}>
                    👉 Insert after "{h.slice(0, 30)}..."
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">Figure Number</label>
            <input
              type="text"
              value={figureNumber}
              onChange={(e) => setFigureNumber(e.target.value)}
              placeholder="Figure 1"
              className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-brand-500 font-mono"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-300">Figure Caption</label>
            <input
              type="text"
              value={figureCaption}
              onChange={(e) => setFigureCaption(e.target.value)}
              placeholder="System Architecture & Flow"
              className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>

        {/* Mini Preview Box */}
        <div className="space-y-2 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Diagram Preview
            </label>
            <span className="text-[10px] text-slate-400 font-mono">{diagramName}</span>
          </div>
          <div className="bg-slate-900/90 rounded-xl border border-slate-800 p-3 max-h-48 overflow-hidden">
            <MermaidRenderer code={mermaidCode} />
          </div>
          <p className="text-center text-[11px] text-slate-400 italic">
            {figureNumber}: {figureCaption}
          </p>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary text-xs py-2 px-4"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isInserting || !selectedRepoId}
            onClick={handleConfirmInsert}
            className="btn-primary text-xs py-2 px-5 flex items-center gap-2 shadow-lg shadow-brand-500/20 disabled:opacity-50"
          >
            {isInserting ? (
              <>
                <div className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                <span>Inserting into Document...</span>
              </>
            ) : (
              <>
                <span>💾</span>
                <span>Confirm & Insert into Document</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
