import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import toast from 'react-hot-toast'
import { api, getErrorMessage } from '../lib/api'
import type { SavedDiagram } from '../components/diagrams/SavedDiagramsModal'
import {
  DIAGRAM_TYPES,
  DIAGRAM_TEMPLATES,
  type DiagramType,
} from '../features/diagrams/templates'

// Lazy load diagram renderer, modals, and summary components
const MermaidRenderer = lazy(() => import('../components/diagrams/MermaidRenderer'))
const SavedDiagramsModal = lazy(() => import('../components/diagrams/SavedDiagramsModal'))
const AddToDocumentModal = lazy(() => import('../components/diagrams/AddToDocumentModal'))
const ProjectAnalysisSummary = lazy(() => import('../components/diagrams/ProjectAnalysisSummary'))

interface RepositoryOption {
  id: string
  name: string
  full_name: string
}

export default function DiagramsPage() {
  const [selectedType, setSelectedType] = useState<DiagramType>('System Architecture')
  const [diagramName, setDiagramName] = useState<string>('CDGS System Architecture')
  const [diagramDescription, setDiagramDescription] = useState<string>('Verified Multi-tier Architecture Model')
  const [mermaidCode, setMermaidCode] = useState<string>(
    DIAGRAM_TEMPLATES['System Architecture'].code,
  )
  const [renderedCode, setRenderedCode] = useState<string>(
    DIAGRAM_TEMPLATES['System Architecture'].code,
  )
  const [currentDiagramId, setCurrentDiagramId] = useState<string | null>(null)
  const [svgString, setSvgString] = useState<string>('')
  const [hasSyntaxError, setHasSyntaxError] = useState(false)

  // Repository Selection State
  const [repositories, setRepositories] = useState<RepositoryOption[]>([])
  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(null)
  const [selectedFocusModule, setSelectedFocusModule] = useState<string>('All Modules')

  // Project Analysis State
  const [projectModel, setProjectModel] = useState<any | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)

  // Refinement State
  const [refinementPrompt, setRefinementPrompt] = useState('')
  const [isRefining, setIsRefining] = useState(false)

  // Saved diagrams & modal states
  const [savedDiagrams, setSavedDiagrams] = useState<SavedDiagram[]>([])
  const [isSavedModalOpen, setIsSavedModalOpen] = useState(false)
  const [isAddToDocOpen, setIsAddToDocOpen] = useState(false)
  const [isLoadingSaved, setIsLoadingSaved] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isExportingPng, setIsExportingPng] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Fetch repositories
  useEffect(() => {
    api
      .get<{ success: boolean; data: { repositories: RepositoryOption[] } }>('/repositories')
      .then((res) => {
        setRepositories(res.data.data.repositories || [])
      })
      .catch((err) => {
        console.error('Failed to load user repositories:', err)
      })
  }, [])

  // Analyze project
  const analyzeProject = useCallback(async (repoId?: string | null) => {
    setIsAnalyzing(true)
    const toastId = toast.loading('Analyzing repository source code and schemas...')
    try {
      const res = await api.post<{
        success: boolean
        data: { projectModel: any }
      }>('/diagrams/analyze', {
        repository_id: repoId || undefined,
      })

      const model = res.data.data.projectModel
      setProjectModel(model)

      // Automatically generate verified diagram for the selected type
      const genRes = await api.post<{
        success: boolean
        data: {
          title: string
          mermaidCode: string
          description: string
          diagramType: string
        }
      }>('/diagrams/generate', {
        diagram_type: selectedType,
        repository_id: repoId || undefined,
        focus_module: selectedFocusModule !== 'All Modules' ? selectedFocusModule : undefined,
      })

      if (genRes.data.data.mermaidCode) {
        setMermaidCode(genRes.data.data.mermaidCode)
        setRenderedCode(genRes.data.data.mermaidCode)
        setDiagramName(genRes.data.data.title || `${model.projectName} — ${selectedType}`)
        setDiagramDescription(genRes.data.data.description || '')
      }

      toast.success('Repository analyzed! Diagram updated with verified evidence.', { id: toastId })
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to analyze repository project'), { id: toastId })
    } finally {
      setIsAnalyzing(false)
    }
  }, [selectedType, selectedFocusModule])

  // Run analysis on initial load
  useEffect(() => {
    analyzeProject(selectedRepoId)
  }, [selectedRepoId, analyzeProject])

  // Fetch saved diagrams on mount
  const fetchSavedDiagrams = useCallback(async () => {
    setIsLoadingSaved(true)
    try {
      const res = await api.get<{
        success: boolean
        data: { diagrams: SavedDiagram[] }
      }>('/diagrams')
      setSavedDiagrams(res.data.data.diagrams || [])
    } catch (err) {
      console.error('Failed to load saved diagrams:', err)
    } finally {
      setIsLoadingSaved(false)
    }
  }, [])

  useEffect(() => {
    fetchSavedDiagrams()
  }, [fetchSavedDiagrams])

  // Handle diagram type change
  const handleTypeChange = async (newType: DiagramType) => {
    setSelectedType(newType)
    try {
      // Try generating verified diagram from backend if analyzed
      const genRes = await api.post<{
        success: boolean
        data: {
          title: string
          mermaidCode: string
          description: string
          diagramType: string
        }
      }>('/diagrams/generate', {
        diagram_type: newType,
        repository_id: selectedRepoId || undefined,
        focus_module: selectedFocusModule !== 'All Modules' ? selectedFocusModule : undefined,
      })

      if (genRes.data.data.mermaidCode) {
        setMermaidCode(genRes.data.data.mermaidCode)
        setRenderedCode(genRes.data.data.mermaidCode)
        if (!currentDiagramId) {
          setDiagramName(genRes.data.data.title)
          setDiagramDescription(genRes.data.data.description)
        }
        return
      }
    } catch {
      // Fallback to local verified template
    }

    const template = DIAGRAM_TEMPLATES[newType]
    if (template) {
      setMermaidCode(template.code)
      setRenderedCode(template.code)
      if (!currentDiagramId) {
        setDiagramName(`${template.name}`)
        setDiagramDescription(template.description)
      }
    }
  }

  // Handle Natural Language Refinement
  const handleRefine = async (customInstruction?: string) => {
    const instruction = customInstruction || refinementPrompt
    if (!instruction.trim()) {
      toast.error('Please enter an instruction or prompt to refine the diagram')
      return
    }

    setIsRefining(true)
    const toastId = toast.loading('Refining diagram layout while preserving project facts...')
    try {
      const res = await api.post<{
        success: boolean
        message: string
        data: { refinedCode: string; explanation: string }
      }>('/diagrams/refine', {
        current_mermaid_code: mermaidCode,
        instruction: instruction.trim(),
        repository_id: selectedRepoId || undefined,
      })

      setMermaidCode(res.data.data.refinedCode)
      setRenderedCode(res.data.data.refinedCode)
      toast.success(res.data.message || 'Diagram refined successfully!', { id: toastId })
      setRefinementPrompt('')
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to refine diagram'), { id: toastId })
    } finally {
      setIsRefining(false)
    }
  }

  // Generate / refresh diagram
  const handleGenerate = () => {
    setRenderedCode(mermaidCode)
    toast.success('Diagram rendered!', { id: 'render-toast' })
  }

  // Reset to verified template
  const handleResetTemplate = () => {
    const template = DIAGRAM_TEMPLATES[selectedType]
    if (template) {
      setMermaidCode(template.code)
      setRenderedCode(template.code)
      toast('Reset to verified template', { icon: '🔄' })
    }
  }

  // Clear editor
  const handleClear = () => {
    setMermaidCode('')
    setRenderedCode('')
    toast('Editor cleared', { icon: '🧹' })
  }

  // Save or update diagram in backend
  const handleSave = async () => {
    if (!diagramName.trim()) {
      toast.error('Please give your diagram a name')
      return
    }
    if (!mermaidCode.trim()) {
      toast.error('Cannot save an empty diagram')
      return
    }

    setIsSaving(true)
    try {
      if (currentDiagramId) {
        const res = await api.put<{
          success: boolean
          data: { diagram: SavedDiagram }
        }>(`/diagrams/${currentDiagramId}`, {
          name: diagramName,
          description: diagramDescription,
          diagram_type: selectedType,
          mermaid_code: mermaidCode,
          repository_id: selectedRepoId || undefined,
        })
        toast.success('Diagram updated successfully!')
        setSavedDiagrams((prev) =>
          prev.map((d) => (d.id === currentDiagramId ? res.data.data.diagram : d)),
        )
      } else {
        const res = await api.post<{
          success: boolean
          data: { diagram: SavedDiagram }
        }>('/diagrams', {
          name: diagramName,
          description: diagramDescription,
          diagram_type: selectedType,
          mermaid_code: mermaidCode,
          repository_id: selectedRepoId || undefined,
        })
        const newDiag = res.data.data.diagram
        setCurrentDiagramId(newDiag.id)
        setSavedDiagrams((prev) => [newDiag, ...prev])
        toast.success('Diagram saved to your account!')
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to save diagram'))
    } finally {
      setIsSaving(false)
    }
  }

  // Load selected diagram from modal
  const handleSelectDiagram = (diagram: SavedDiagram) => {
    setCurrentDiagramId(diagram.id)
    setDiagramName(diagram.name)
    setDiagramDescription(diagram.description || '')
    setSelectedType(
      DIAGRAM_TYPES.includes(diagram.diagram_type as DiagramType)
        ? (diagram.diagram_type as DiagramType)
        : 'System Architecture',
    )
    setMermaidCode(diagram.mermaid_code)
    setRenderedCode(diagram.mermaid_code)
    toast.success(`Loaded "${diagram.name}"`)
  }

  // Delete diagram
  const handleDeleteDiagram = async (id: string) => {
    try {
      await api.delete(`/diagrams/${id}`)
      setSavedDiagrams((prev) => prev.filter((d) => d.id !== id))
      if (currentDiagramId === id) {
        setCurrentDiagramId(null)
      }
      toast.success('Diagram deleted')
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to delete diagram'))
    }
  }

  // Duplicate diagram
  const handleDuplicateDiagram = async (id: string) => {
    try {
      const res = await api.post<{ success: boolean; data: { diagram: SavedDiagram } }>(
        `/diagrams/${id}/duplicate`,
      )
      setSavedDiagrams((prev) => [res.data.data.diagram, ...prev])
      toast.success('Diagram duplicated')
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to duplicate diagram'))
    }
  }

  // Export handlers (dynamically import export utilities on-demand)
  const handleExportSvg = async () => {
    if (!svgString) {
      toast.error('No rendered diagram to export')
      return
    }
    const { exportSvg } = await import('../features/diagrams/exportUtils')
    exportSvg(svgString, diagramName)
    toast.success('SVG downloaded')
  }

  const handleExportPng = async () => {
    if (!svgString) {
      toast.error('No rendered diagram to export')
      return
    }
    setIsExportingPng(true)
    try {
      const { exportPng } = await import('../features/diagrams/exportUtils')
      await exportPng(svgString, diagramName)
      toast.success('High-resolution PNG downloaded')
    } catch (err) {
      toast.error('Failed to export PNG')
    } finally {
      setIsExportingPng(false)
    }
  }

  const handleExportCode = async () => {
    const { exportSourceCode } = await import('../features/diagrams/exportUtils')
    exportSourceCode(mermaidCode, diagramName)
    toast.success('Mermaid source (.mmd) downloaded')
  }

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(mermaidCode)
      toast.success('Mermaid code copied to clipboard!')
    } catch {
      toast.error('Could not copy to clipboard')
    }
  }

  const lineCount = Math.max(mermaidCode.split('\n').length, 1)

  return (
    <div className="max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-slide-up space-y-6">
      {/* Top Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-brand-900/40 text-xl font-bold">
              📐
            </div>
            <div>
              <h1 className="text-3xl font-extrabold text-slate-100 flex items-center gap-3">
                Project-Aware Diagram Generator
                {currentDiagramId && (
                  <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-medium">
                    Saved
                  </span>
                )}
              </h1>
              <p className="text-sm text-slate-400">
                Ground software engineering diagrams in actual repository contents, verify evidence, and embed into documentation.
              </p>
            </div>
          </div>
        </div>

        {/* Global Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Target Project Selector */}
          <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-1.5 shadow-sm">
            <span className="text-xs text-slate-400">Project:</span>
            <select
              value={selectedRepoId || ''}
              onChange={(e) => setSelectedRepoId(e.target.value ? e.target.value : null)}
              className="bg-transparent text-xs text-slate-200 font-semibold focus:outline-none cursor-pointer"
            >
              <option value="" className="bg-slate-900 text-slate-200">
                ⭐ Current Project (CDGS)
              </option>
              {repositories.map((r) => (
                <option key={r.id} value={r.id} className="bg-slate-900 text-slate-200">
                  📦 {r.full_name || r.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => analyzeProject(selectedRepoId)}
            className="btn-secondary text-xs py-2 px-3.5 flex items-center gap-2"
            title="Scan repository AST and refresh verified project model"
          >
            <span className={isAnalyzing ? 'animate-spin' : ''}>⚡</span>
            <span>{isAnalyzing ? 'Analyzing…' : 'Analyze Project'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsSavedModalOpen(true)}
            className="btn-secondary text-xs py-2 px-3.5 flex items-center gap-2"
          >
            <span>📁</span>
            <span>Saved Diagrams ({savedDiagrams.length})</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="btn-primary text-xs py-2 px-4 flex items-center gap-2 shadow-lg shadow-brand-500/20"
          >
            <span>💾</span>
            <span>{isSaving ? 'Saving…' : currentDiagramId ? 'Update' : 'Save'}</span>
          </button>

          {/* Add to Document Button */}
          <button
            type="button"
            onClick={() => setIsAddToDocOpen(true)}
            className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-medium text-xs py-2 px-4 rounded-xl flex items-center gap-2 shadow-lg shadow-emerald-900/30 transition-all border border-emerald-400/30"
            title="Embed this diagram directly into an existing documentation document"
          >
            <span className="text-sm">📑</span>
            <span>Add to Document</span>
          </button>
        </div>
      </div>

      {/* Project Evidence & Analysis Summary Panel */}
      <Suspense fallback={<div className="h-20 animate-pulse bg-white/5 rounded-2xl" />}>
        <ProjectAnalysisSummary
          projectModel={projectModel}
          loading={isAnalyzing}
          onReanalyze={() => analyzeProject(selectedRepoId)}
          selectedRepoName={
            repositories.find((r) => r.id === selectedRepoId)?.name || 'CDGS_finalyear'
          }
        />
      </Suspense>

      {/* Diagram Type & Module Focus Filter Bar */}
      <div className="glass-card p-4 rounded-2xl border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-2">
            <span>Diagram Type:</span>
            <span className="text-brand-400 font-mono text-[11px] font-normal">
              ({selectedType})
            </span>
          </span>

          {/* Focus Subsystem Filter */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">Focus Subsystem:</span>
            <select
              value={selectedFocusModule}
              onChange={(e) => {
                setSelectedFocusModule(e.target.value)
                setTimeout(() => handleTypeChange(selectedType), 50)
              }}
              className="bg-slate-900 text-xs text-slate-200 border border-slate-700 rounded-lg px-2.5 py-1 focus:outline-none focus:border-brand-500 font-mono"
            >
              <option value="All Modules">Full System Overview</option>
              <option value="Auth">Authentication & Security Flow</option>
              <option value="Pipeline">Documentation Pipeline Engine</option>
              <option value="Database">Database Schema & Relational Tier</option>
              <option value="API">API Routing & Controller Layer</option>
            </select>
          </div>
        </div>

        {/* Diagram Type Chips */}
        <div className="flex flex-wrap gap-2">
          {DIAGRAM_TYPES.map((type) => {
            const isSelected = selectedType === type
            return (
              <button
                key={type}
                type="button"
                onClick={() => handleTypeChange(type)}
                className={`text-xs px-3 py-1.5 rounded-xl border transition-all flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-brand-500 text-white font-semibold border-brand-400 shadow-md shadow-brand-500/25'
                    : 'glass-card border-white/5 text-slate-300 hover:text-slate-100 hover:border-white/15'
                }`}
              >
                <span>
                  {type === 'System Architecture'
                    ? '🏛️'
                    : type.includes('Sequence')
                    ? '⏱️'
                    : type.includes('Class')
                    ? '📦'
                    : type.includes('ER')
                    ? '🗄️'
                    : type.includes('Component')
                    ? '🧩'
                    : type.includes('Deployment')
                    ? '🐳'
                    : type.includes('Auth')
                    ? '🔐'
                    : '📊'}
                </span>
                <span>{type}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Natural Language Diagram Refinement Bar */}
      <div className="glass-card p-3 sm:p-4 rounded-2xl border border-white/10 space-y-2.5 bg-gradient-to-r from-slate-900/80 to-brand-950/20">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-200 flex items-center gap-1.5">
            <span className="text-brand-400">✨</span>
            <span>Refine Diagram with Natural Language Instruction</span>
          </span>
          <span className="text-[11px] text-slate-400">Preserves verified project facts</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={refinementPrompt}
            onChange={(e) => setRefinementPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleRefine()}
            placeholder="e.g. Change to horizontal layout, focus on auth flow, show database relationships..."
            className="flex-1 bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-brand-500 font-sans"
          />
          <button
            type="button"
            disabled={isRefining}
            onClick={() => handleRefine()}
            className="btn-primary text-xs py-2 px-4 flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            <span className={isRefining ? 'animate-spin' : ''}>✨</span>
            <span>{isRefining ? 'Refining…' : 'Refine Diagram'}</span>
          </button>
        </div>

        {/* Suggestion Chips */}
        <div className="flex flex-wrap gap-1.5 items-center pt-0.5">
          <span className="text-[10px] text-slate-500 font-mono">Suggestions:</span>
          {[
            'Horizontal Layout',
            'Vertical Layout',
            'Focus on Auth Flow',
            'Show Database Tables',
            'Deployment Topology',
          ].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleRefine(chip)}
              className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800/80 hover:bg-brand-500/20 text-slate-300 hover:text-brand-300 border border-slate-700/60 transition-colors"
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>

      {/* Main Authoring Workspace: Dual Pane (Code Editor vs Live Canvas) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Pane: Diagram Metadata & Mermaid Code Editor (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="glass-card p-5 rounded-2xl border border-white/10 space-y-4">
            {/* Diagram Title & Description */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Diagram Title
                </label>
                <input
                  type="text"
                  value={diagramName}
                  onChange={(e) => setDiagramName(e.target.value)}
                  placeholder="Diagram Title..."
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-brand-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Description / Documentation Caption
                </label>
                <input
                  type="text"
                  value={diagramDescription}
                  onChange={(e) => setDiagramDescription(e.target.value)}
                  placeholder="Optional architectural description..."
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-brand-500"
                />
              </div>
            </div>

            {/* Code Editor Header */}
            <div className="flex items-center justify-between border-t border-white/5 pt-3">
              <span className="text-xs font-semibold text-slate-400 uppercase font-mono tracking-wider flex items-center gap-2">
                <span>Mermaid Source</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                  {lineCount} lines
                </span>
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResetTemplate}
                  className="text-[11px] text-slate-400 hover:text-slate-200 px-2 py-1 rounded bg-white/5 hover:bg-white/10 transition-colors"
                  title="Reset to default template"
                >
                  🔄 Reset
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="text-[11px] text-slate-400 hover:text-slate-200 px-2 py-1 rounded bg-white/5 hover:bg-white/10 transition-colors"
                  title="Clear editor"
                >
                  🧹 Clear
                </button>
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="btn-primary text-xs py-1 px-3"
                  title="Render diagram (Ctrl+Enter)"
                >
                  ▶ Render
                </button>
              </div>
            </div>

            {/* Mermaid Syntax Textarea */}
            <div className="relative rounded-xl border border-slate-700/80 bg-slate-950 overflow-hidden font-mono text-xs">
              <textarea
                ref={textareaRef}
                value={mermaidCode}
                onChange={(e) => setMermaidCode(e.target.value)}
                rows={20}
                spellCheck={false}
                placeholder="Enter Mermaid.js code here..."
                className="w-full bg-transparent text-slate-200 p-4 focus:outline-none resize-y leading-relaxed font-mono"
              />
            </div>
          </div>
        </div>

        {/* Right Pane: Live Interactive Diagram Preview Canvas (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="glass-card p-5 rounded-2xl border border-white/10 space-y-4">
            {/* Canvas Header & Export Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-bold text-slate-200">
                  Live Vector Preview
                </span>
                {projectModel && (
                  <span className="text-[10px] text-emerald-300 font-mono px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30">
                    Verified Repository Model
                  </span>
                )}
              </div>

              {/* Export Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1"
                  title="Download SVG vector graphic"
                >
                  <span>🖼️</span>
                  <span>SVG</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingPng}
                  onClick={handleExportPng}
                  className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1"
                  title="Download High-Res PNG graphic"
                >
                  <span>📷</span>
                  <span>{isExportingPng ? 'Exporting…' : 'PNG'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCode}
                  className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1"
                  title="Download .mmd file"
                >
                  <span>📄</span>
                  <span>Code</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1"
                  title="Copy Mermaid code to clipboard"
                >
                  <span>📋</span>
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddToDocOpen(true)}
                  className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5 shadow-md shadow-brand-500/20"
                  title="Embed into documentation report"
                >
                  <span>📑</span>
                  <span>Add to Document</span>
                </button>
              </div>
            </div>

            {/* Mermaid Renderer Component with Pan & Zoom */}
            <div className="bg-slate-950/90 rounded-xl border border-slate-800 p-2 min-h-[500px]">
              <Suspense fallback={
                <div className="min-h-[480px] flex items-center justify-center text-slate-400 font-mono text-xs">
                  Loading diagram editor engine…
                </div>
              }>
                <MermaidRenderer
                  code={renderedCode}
                  onSvgReady={setSvgString}
                  onErrorChange={setHasSyntaxError}
                />
              </Suspense>
            </div>

            {/* Diagram Caption / Figure Footer */}
            <div className="flex items-center justify-between text-xs text-slate-400 border-t border-white/5 pt-3">
              <span className="italic flex items-center gap-2">
                {hasSyntaxError && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-red-500/20 text-red-300 border border-red-500/30 font-mono not-italic font-semibold">
                    Syntax Error
                  </span>
                )}
                Figure: {diagramName} — {diagramDescription || 'Continuous Documentation Generation System'}
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                Type: {selectedType}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Saved Diagrams Modal */}
      {isSavedModalOpen && (
        <Suspense fallback={null}>
          <SavedDiagramsModal
            isOpen={isSavedModalOpen}
            onClose={() => setIsSavedModalOpen(false)}
            diagrams={savedDiagrams}
            activeDiagramId={currentDiagramId}
            onSelectDiagram={handleSelectDiagram}
            onDeleteDiagram={handleDeleteDiagram}
            onDuplicateDiagram={handleDuplicateDiagram}
            isLoading={isLoadingSaved}
          />
        </Suspense>
      )}

      {/* Add To Document Modal */}
      {isAddToDocOpen && (
        <Suspense fallback={null}>
          <AddToDocumentModal
            isOpen={isAddToDocOpen}
            onClose={() => setIsAddToDocOpen(false)}
            diagramName={diagramName}
            diagramDescription={diagramDescription}
            mermaidCode={mermaidCode}
            currentDiagramId={currentDiagramId}
            initialRepoId={selectedRepoId}
            onInserted={(_doc) => {
              fetchSavedDiagrams()
            }}
          />
        </Suspense>
      )}
    </div>
  )
}
