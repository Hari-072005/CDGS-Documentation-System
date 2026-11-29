import { useEffect, useState, useCallback, lazy, Suspense } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { api, getErrorMessage } from '../lib/api'
import type { Repository } from '../components/RepositoryCard'
import {
  isHardwareConnected,
  sendHardwareCommand,
  connectESP32,
  subscribeHardwareState,
  notifyPipelineTerminalStatus,
  resetPipelineRunNotification,
  type HardwareState,
} from '../utils/hardware'
import { exportDocumentationPdfClientSide } from '../utils/pdfExport'

// Lazy load heavy modals and diagram engines
const FileViewerModal = lazy(() => import('../components/FileViewerModal'))
const MermaidRenderer = lazy(() => import('../components/diagrams/MermaidRenderer'))
const PipelineDiagramSelectorModal = lazy(() => import('../components/diagrams/PipelineDiagramSelectorModal'))

interface LanguageItem {
  name: string
  bytes: number
  percentage: number
}

interface CommitItem {
  sha: string
  commit: {
    message: string
    author: {
      name: string
      date: string
    }
  }
  author: {
    login: string
    avatar_url: string
  } | null
  html_url: string
}

interface TreeItem {
  path: string
  mode: string
  type: 'blob' | 'tree'
  sha: string
  size?: number
}

interface DocVersionItem {
  id: string
  version_number: number
  commit_sha: string
  published_at: string
  created_at: string
}

interface DocArtifactItem {
  id: string
  file_path: string
  doc_type: string
  title: string
  content: string
  token_count: number
  model_used: string
}

interface PipelineRunItem {
  id: string
  commit_sha: string
  before_sha: string | null
  branch: string
  status: 'queued' | 'running' | 'success' | 'failed' | 'retrying'
  current_stage: string
  duration_ms: number | null
  error_message: string | null
  trigger_type: string
  created_at: string
  retry_count: number
}

function getStageBadge(status: PipelineRunItem['status']) {
  switch (status) {
    case 'success': return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
    case 'running': return 'bg-blue-500/10 text-blue-400 border-blue-500/20'
    case 'queued': return 'bg-slate-500/10 text-slate-300 border-slate-500/20'
    case 'retrying': return 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    case 'failed': return 'bg-rose-500/10 text-rose-400 border-rose-500/20'
    default: return 'bg-slate-500/10 text-slate-400 border-slate-500/20'
  }
}

const LANG_COLORS: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#f1e05a',
  Python: '#3572A5',
  HTML: '#e34c26',
  CSS: '#563d7c',
  Shell: '#89e051',
  Go: '#00ADD8',
  Rust: '#dea584',
  Java: '#b07219',
  C: '#555555',
  'C++': '#f34b7d',
  PHP: '#4F5D95',
  Ruby: '#701516',
}

function getLangColor(lang: string): string {
  return LANG_COLORS[lang] ?? '#6e7681'
}

function formatBytes(bytes?: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * RepositoryDetailPage — /repositories/:id (protected)
 * Developer workbench displaying repository details, directory tree, commits,
 * and versioned architecture documentation with embedded vector Mermaid diagrams.
 */
export default function RepositoryDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [repo, setRepo] = useState<Repository | null>(null)
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTriggerSha, setActiveTriggerSha] = useState<string | 'header' | null>(null)
  const isRunningAny = activeTriggerSha !== null

  // Tabs: 'tree' | 'commits' | 'languages' | 'docs' | 'pipeline'
  const [activeTab, setActiveTab] = useState<'tree' | 'commits' | 'languages' | 'docs' | 'pipeline'>('tree')

  // Tab Data States
  const [languages, setLanguages] = useState<LanguageItem[]>([])
  const [totalLangBytes, setTotalLangBytes] = useState(0)
  const [commits, setCommits] = useState<CommitItem[]>([])
  const [tree, setTree] = useState<TreeItem[]>([])
  const [loadingTab, setLoadingTab] = useState(false)
  const [treeSearch, setTreeSearch] = useState('')

  // Documentation States
  const [docVersions, setDocVersions] = useState<DocVersionItem[]>([])
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null)
  const [docArtifacts, setDocArtifacts] = useState<DocArtifactItem[]>([])
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null)
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [docsSearchQuery, setDocsSearchQuery] = useState('')
  const [exportingPdf, setExportingPdf] = useState(false)
  const [exportingDocx, setExportingDocx] = useState(false)
  const [docViewMode, setDocViewMode] = useState<'rendered' | 'raw'>('rendered')

  // Pipeline Runs States
  const [pipelineRuns, setPipelineRuns] = useState<PipelineRunItem[]>([])
  const [loadingPipeline, setLoadingPipeline] = useState(false)
  const [backfillingAll, setBackfillingAll] = useState(false)

  // ESP32 Hardware Integration State
  const [hwState, setHwState] = useState<HardwareState>({
    status: 'DISCONNECTED',
    greenLed: false,
    redLed: false,
    buzzer: false,
    lastResponse: 'Waiting for device...',
    lastError: null,
  })

  useEffect(() => {
    const unsub = subscribeHardwareState((st) => setHwState(st))
    return () => unsub()
  }, [])

  // Diagram Selection & Pipeline Options Modal
  const [diagramModalOpen, setDiagramModalOpen] = useState(false)
  const [pendingCommitSha, setPendingCommitSha] = useState<string | undefined>(undefined)

  function openDiagramSelectionModal(commitSha?: string) {
    setPendingCommitSha(commitSha)
    setDiagramModalOpen(true)
  }

  // Directory navigation state
  const [currentDir, setCurrentDir] = useState<string>('')

  // Selected file for reading modal
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null)

  // 1. Fetch Repository Metadata
  useEffect(() => {
    if (!id) return
    let isMounted = true
    setLoading(true)

    api
      .get<{ success: boolean; data: { repository: Repository } }>(`/repositories/${id}`)
      .then((res) => {
        if (isMounted) {
          setRepo(res.data.data.repository)
        }
      })
      .catch(() => {
        if (isMounted) {
          toast.error('Repository not found')
          navigate('/repositories')
        }
      })
      .finally(() => {
        if (isMounted) {
          setLoading(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [id, navigate])

  // 2. Fetch Tab Data helper
  const loadTabData = useCallback(
    (tab: 'tree' | 'commits' | 'languages' | 'docs' | 'pipeline', force = false) => {
      if (!id) return

      if (!force) {
        if (tab === 'tree' && tree.length > 0) return
        if (tab === 'commits' && commits.length > 0) return
        if (tab === 'languages' && languages.length > 0) return
        if (tab === 'docs' && docArtifacts.length > 0) return
      }

      setLoadingTab(true)
      if (tab === 'docs') {
        setLoadingDocs(true)
        api
          .get<{ success: boolean; data: { version: DocVersionItem | null; documents: DocArtifactItem[] } }>(
            `/repositories/${id}/docs/latest`,
          )
          .then((res) => {
            const version = res.data.data.version
            const docs = res.data.data.documents ?? []
            setDocArtifacts(docs)
            if (version) {
              setSelectedVersionId(version.id)
              setDocVersions([version])
            }
            if (docs.length > 0) {
              setSelectedArtifactId(docs[0].id)
            }
          })
          .catch(() => {
            toast.error('Failed to load generated documentation')
          })
          .finally(() => {
            setLoadingTab(false)
            setLoadingDocs(false)
          })
        return
      }

      if (tab === 'pipeline') {
        setLoadingPipeline(true)
        api
          .get<{ success: boolean; data: { runs: PipelineRunItem[]; total: number } }>(
            `/pipeline-runs?repositoryId=${id}&limit=20`,
          )
          .then((res) => setPipelineRuns(res.data.data.runs ?? []))
          .catch(() => toast.error('Failed to load pipeline runs'))
          .finally(() => {
            setLoadingTab(false)
            setLoadingPipeline(false)
          })
        return
      }

      api
        .get<{ success: boolean; data: any }>(`/repositories/${id}/${tab}`)
        .then((res) => {
          if (tab === 'tree') setTree(res.data.data.tree ?? [])
          if (tab === 'commits') setCommits(res.data.data.commits ?? [])
          if (tab === 'languages') {
            setLanguages(res.data.data.languages ?? [])
            setTotalLangBytes(res.data.data.totalBytes ?? 0)
          }
        })
        .catch(() => {
          // Soft error handling
        })
        .finally(() => setLoadingTab(false))
    },
    [id, tree.length, commits.length, languages.length, docArtifacts.length],
  )

  function handleTabChange(tab: 'tree' | 'commits' | 'languages' | 'docs' | 'pipeline') {
    setActiveTab(tab)
    loadTabData(tab)
  }

  // Load tree and languages once repo is available
  useEffect(() => {
    if (repo && id) {
      loadTabData('tree')
      loadTabData('languages')
    }
  }, [repo, id, loadTabData])

  // 3. Pipeline polling — auto-refresh every 4 seconds when active runs exist on pipeline tab
  useEffect(() => {
    if (activeTab !== 'pipeline') return
    const hasActive = pipelineRuns.some((r) => r.status === 'queued' || r.status === 'running')
    if (!hasActive) return

    const interval = setInterval(() => {
      if (!id) return
      api
        .get<{ success: boolean; data: { runs: PipelineRunItem[] } }>(
          `/pipeline-runs?repositoryId=${id}&limit=20`,
        )
        .then((res) => setPipelineRuns(res.data.data.runs ?? []))
        .catch(() => {})
    }, 4000)

    return () => clearInterval(interval)
  }, [activeTab, pipelineRuns, id])

  async function handleRefresh() {
    if (!id) return
    setRefreshing(true)
    try {
      setTree([])
      setCommits([])
      setLanguages([])
      await Promise.all([
        api.get(`/repositories/${id}/tree`).then((res) => setTree(res.data.data.tree ?? [])),
        api.get(`/repositories/${id}/commits`).then((res) => setCommits(res.data.data.commits ?? [])),
        api.get(`/repositories/${id}/languages`).then((res) => {
          setLanguages(res.data.data.languages ?? [])
          setTotalLangBytes(res.data.data.totalBytes ?? 0)
        }),
      ])
      toast.success('Repository data refreshed from GitHub!')
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to refresh repository data.'))
    } finally {
      setRefreshing(false)
    }
  }

  async function handleDelete() {
    if (!repo) return
    if (!window.confirm(`Disconnect "${repo.full_name}"? This only removes the local connection.`)) return

    setDeleting(true)
    try {
      await api.delete(`/repositories/${repo.id}`)
      toast.success(`${repo.full_name} disconnected.`)
      navigate('/repositories')
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to disconnect repository.'))
      setDeleting(false)
    }
  }

  /**
   * Polls an active pipeline run until final completion or failure,
   * dispatching appropriate hardware signals (SUCCESS / ERROR) to ESP32 exactly once.
   */
  async function pollPipelineRunCompletion(runId: string) {
    let attempts = 0
    const maxAttempts = 35 // Poll every 2s up to ~70 seconds
    const interval = setInterval(async () => {
      attempts++
      try {
        const res = await api.get<{
          success: boolean
          data: { run?: { id: string; status: 'queued' | 'running' | 'success' | 'failed' | 'retrying' } }
        }>(`/pipeline-runs/${runId}`)

        const run = res.data.data?.run
        if (!run) return

        if (run.status === 'success') {
          clearInterval(interval)
          loadTabData('docs', true)
          void notifyPipelineTerminalStatus(runId, 'success')
        } else if (run.status === 'failed') {
          clearInterval(interval)
          void notifyPipelineTerminalStatus(runId, 'failed')
        } else if (attempts >= maxAttempts) {
          clearInterval(interval)
          loadTabData('docs', true)
        }
      } catch {
        // Network/transient errors during polling must NOT trigger an erroneous hardware error alert
        if (attempts >= maxAttempts) {
          clearInterval(interval)
        }
      }
    }, 2000)
  }

  async function handleTriggerPipeline(
    commitSha?: string,
    diagramOptions?: {
      mode: 'ai_recommended' | 'custom' | 'all_applicable'
      selectedDiagramTypes: string[]
    },
  ) {
    if (!id) return
    setActiveTriggerSha(commitSha || 'header')

    // 1. Hardware Integration: Send IDLE signal when documentation generation begins
    // Both LEDs remain OFF, buzzer is silent while generation runs
    if (isHardwareConnected()) {
      sendHardwareCommand('IDLE', { waitForAck: false }).catch(() => {})
    }

    try {
      const res = await api.post<{
        success: boolean
        message: string
        data?: { pipelineRun?: { id: string } }
      }>(`/repositories/${id}/trigger-pipeline`, {
        commitSha,
        diagramOptions,
      })
      toast.success(res.data.message || 'Pipeline run triggered successfully!')
      setActiveTab('docs')

      const runId = res.data.data?.pipelineRun?.id
      if (runId) {
        resetPipelineRunNotification(runId)
        void pollPipelineRunCompletion(runId)
      } else {
        setTimeout(() => {
          loadTabData('docs', true)
        }, 3000)
      }
    } catch (err: unknown) {
      // 2. Hardware Integration: Send ERROR signal if triggering pipeline fails
      if (isHardwareConnected()) {
        sendHardwareCommand('ERROR', { waitForAck: false }).catch(() => {})
      }
      toast.error(getErrorMessage(err, 'Failed to trigger pipeline run.'))
    } finally {
      setActiveTriggerSha(null)
    }
  }

  async function handleExportPdf() {
    if (!id) return
    if (docArtifacts.length === 0) {
      toast.error('No generated documentation available yet. Please click "Run Pipeline & Build Docs" first.')
      return
    }

    const pdfOpId = `pdf-${selectedVersionId || 'latest'}-${Date.now()}`
    // Operation begins: Send IDLE so buzzer remains OFF and LEDs remain OFF
    if (isHardwareConnected()) {
      sendHardwareCommand('IDLE', { waitForAck: false }).catch(() => {})
    }

    setExportingPdf(true)
    const toastId = toast.loading('Generating professional PDF documentation report...')
    try {
      const endpoint = selectedVersionId
        ? `/repositories/${id}/docs/versions/${selectedVersionId}/pdf`
        : `/repositories/${id}/docs/latest/pdf`

      const response = await api.get(endpoint, {
        responseType: 'blob',
        timeout: 90_000,
      })

      // Inspect if server returned a JSON error payload disguised as a blob
      if (response.data && response.data.type === 'application/json') {
        const text = await response.data.text()
        let errMsg = 'Server-side PDF export returned an error'
        try {
          const json = JSON.parse(text)
          if (json.error) errMsg = json.error
          else if (json.message) errMsg = json.message
        } catch {
          // keep errMsg
        }
        throw new Error(errMsg)
      }

      const blob = new Blob([response.data], { type: 'application/pdf' })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      const safeRepoName = (repo?.name || 'repository').replace(/[^a-zA-Z0-9_-]/g, '_')
      link.setAttribute('download', `${safeRepoName}-documentation.pdf`)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)

      toast.success('PDF report exported and downloaded successfully!', { id: toastId })
      void notifyPipelineTerminalStatus(pdfOpId, 'success')
    } catch (err: unknown) {
      console.warn('[CDGS] Backend PDF download fallback to client-side:', err)
      // Fallback: Use client-side high-fidelity vector PDF print exporter
      try {
        const currentVersion = docVersions.find((v) => v.id === selectedVersionId) || docVersions[0]
        await exportDocumentationPdfClientSide({
          repo: repo || { name: 'repository' },
          versionNumber: currentVersion?.version_number || 1,
          commitSha: currentVersion?.commit_sha || 'HEAD',
          publishedAt: currentVersion?.published_at || currentVersion?.created_at,
          docArtifacts,
        })
        toast.success('PDF report ready! Select "Save as PDF" to download.', { id: toastId })
        void notifyPipelineTerminalStatus(pdfOpId, 'success')
      } catch (fallbackErr: any) {
        void notifyPipelineTerminalStatus(pdfOpId, 'failed')
        toast.error('Could not export PDF report. Please try "Export Word (.docx)".', { id: toastId })
      }
    } finally {
      setExportingPdf(false)
    }
  }

  async function handleExportDocx() {
    if (!id) return
    if (docArtifacts.length === 0) {
      toast.error('No generated documentation available yet. Please click "Run Pipeline & Build Docs" first.')
      return
    }

    const docxOpId = `docx-${selectedVersionId || 'latest'}-${Date.now()}`
    // Operation begins: Send IDLE so buzzer remains OFF and LEDs remain OFF
    if (isHardwareConnected()) {
      sendHardwareCommand('IDLE', { waitForAck: false }).catch(() => {})
    }

    setExportingDocx(true)
    const toastId = toast.loading('Generating professional Word (.docx) documentation report with diagrams...')
    try {
      // 1. Primary: POST /repositories/:id/generate-docx with version payload
      const endpoint = `/repositories/${id}/generate-docx`
      let response: any
      try {
        response = await api.post(
          endpoint,
          { versionId: selectedVersionId },
          {
            responseType: 'blob',
            timeout: 120_000,
          },
        )
      } catch (postErr) {
        // Fallback: GET /repositories/:id/docs/latest/docx
        const fallbackEndpoint = selectedVersionId
          ? `/repositories/${id}/docs/versions/${selectedVersionId}/docx`
          : `/repositories/${id}/docs/latest/docx`
        response = await api.get(fallbackEndpoint, {
          responseType: 'blob',
          timeout: 120_000,
        })
      }

      // Inspect if server returned a JSON error payload disguised as a blob
      if (response.data && response.data.type === 'application/json') {
        const text = await response.data.text()
        let errMsg = 'Server-side Word (.docx) export returned an error'
        try {
          const json = JSON.parse(text)
          if (json.error) errMsg = json.error
          else if (json.message) errMsg = json.message
        } catch {
          // keep errMsg
        }
        throw new Error(errMsg)
      }

      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      const safeRepoName = (repo?.name || 'repository').replace(/[^a-zA-Z0-9_-]/g, '_')
      link.setAttribute('download', `${safeRepoName}-documentation.docx`)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)

      toast.success('Word (.docx) report exported and downloaded successfully!', { id: toastId })
      void notifyPipelineTerminalStatus(docxOpId, 'success')
    } catch (err: any) {
      void notifyPipelineTerminalStatus(docxOpId, 'failed')
      let errMsg = 'Failed to export Word (.docx) documentation report'
      if (err?.response?.data instanceof Blob) {
        try {
          const blobText = await err.response.data.text()
          try {
            const json = JSON.parse(blobText)
            if (json.error) errMsg = json.error
            else if (json.message) errMsg = json.message
          } catch {
            if (blobText && blobText.length < 250 && !blobText.includes('<!DOCTYPE')) {
              errMsg = blobText
            }
          }
        } catch {
          // ignore
        }
      } else {
        errMsg = getErrorMessage(err, errMsg)
      }
      toast.error(errMsg, { id: toastId })
    } finally {
      setExportingDocx(false)
    }
  }

  function parseDocSegments(content: string): Array<{ type: 'text' | 'mermaid'; content: string }> {
    const segments: Array<{ type: 'text' | 'mermaid'; content: string }> = []
    const mermaidRegex = /```mermaid\s*([\s\S]*?)```/gi
    let lastIndex = 0
    let match: RegExpExecArray | null

    while ((match = mermaidRegex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        segments.push({
          type: 'text',
          content: content.slice(lastIndex, match.index),
        })
      }
      segments.push({
        type: 'mermaid',
        content: match[1].trim(),
      })
      lastIndex = match.index + match[0].length
    }

    if (lastIndex < content.length) {
      segments.push({
        type: 'text',
        content: content.slice(lastIndex),
      })
    }

    return segments.length > 0 ? segments : [{ type: 'text', content }]
  }

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
      </div>
    )
  }

  if (!repo) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center">
        <div className="glass-card p-8">
          <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-slate-100 mb-2">Repository Not Found</h2>
          <p className="text-slate-400 text-sm mb-6 leading-relaxed">
            The requested repository could not be found or you do not have permission to view it.
          </p>
          <Link to="/repositories" className="btn-primary">
            ← Back to Repositories
          </Link>
        </div>
      </div>
    )
  }

  // Directory Filtering Logic
  const isSearching = treeSearch.trim().length > 0

  const currentDirectoryItems = isSearching
    ? tree.filter((item) => item.path.toLowerCase().includes(treeSearch.toLowerCase()))
    : tree.filter((item) => {
        if (!currentDir) {
          return !item.path.includes('/')
        }
        if (!item.path.startsWith(`${currentDir}/`)) return false
        const relativePath = item.path.slice(currentDir.length + 1)
        return !relativePath.includes('/')
      })

  const dirParts = currentDir ? currentDir.split('/') : []

  function navigateUp() {
    if (!currentDir) return
    const parts = currentDir.split('/')
    parts.pop()
    setCurrentDir(parts.join('/'))
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 animate-slide-up space-y-6">
      {/* Breadcrumb Header */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-400">
        <Link to="/repositories" className="hover:text-slate-200 transition-colors">
          Repositories
        </Link>
        <span className="text-slate-600">/</span>
        <span className="text-slate-200 font-medium">{repo.full_name}</span>
      </nav>

      {/* Main Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {repo.full_name}
            </h1>
            <span
              className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border ${
                repo.is_private
                  ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                  : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
              }`}
            >
              {repo.is_private ? 'Private' : 'Public'}
            </span>
          </div>
          {repo.description && (
            <p className="text-sm text-slate-400 mt-1 max-w-2xl leading-relaxed">
              {repo.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* ESP32 Hardware Status / Quick Connect */}
          {hwState.status === 'CONNECTED' ? (
            <span
              className="badge-emerald py-1.5 px-3 text-xs flex items-center gap-1.5 border border-emerald-500/30"
              title="ESP32 hardware connected on Web Serial (GPIO 2, 4, 22 active)"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-mono font-medium">ESP32 Ready</span>
              {hwState.greenLed && <span className="text-[10px] text-emerald-300 font-bold ml-0.5">● LED 2</span>}
              {hwState.redLed && <span className="text-[10px] text-rose-300 font-bold ml-0.5">● LED 4</span>}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                void connectESP32().catch((err: unknown) => {
                  const error = err as Error
                  if (error.name !== 'NotFoundError') toast.error(error.message || 'Failed to connect ESP32.')
                })
              }}
              className="btn-secondary text-xs !py-1.5 !px-3 text-slate-300 hover:text-white"
              title="Connect ESP32 hardware via Web Serial"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="4" y="4" width="16" height="16" rx="2" />
                <rect x="9" y="9" width="6" height="6" />
                <line x1="9" y1="1" x2="9" y2="4" />
                <line x1="15" y1="1" x2="15" y2="4" />
              </svg>
              <span>Connect ESP32</span>
            </button>
          )}

          <button
            type="button"
            disabled={isRunningAny}
            onClick={() => openDiagramSelectionModal()}
            className="btn-primary"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={activeTriggerSha === 'header' ? 'animate-spin' : ''}
              aria-hidden="true"
            >
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
            {activeTriggerSha === 'header' ? 'Running Pipeline…' : 'Run Pipeline & Build Docs'}
          </button>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => { void handleRefresh() }}
            className="btn-secondary"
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
              className={refreshing ? 'animate-spin' : ''}
              aria-hidden="true"
            >
              <path d="M14 8A6 6 0 1 1 8 2M14 2V8H8" />
            </svg>
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>

          {repo.html_url && (
            <a
              href={repo.html_url}
              id="repo-github-link"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
            >
              <span>GitHub</span>
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 12L12 4M12 4H6M12 4V10" />
              </svg>
            </a>
          )}

          <button
            id="repo-disconnect"
            type="button"
            disabled={deleting}
            onClick={() => { void handleDelete() }}
            className="btn-danger"
          >
            {deleting ? 'Disconnecting…' : 'Disconnect'}
          </button>
        </div>
      </div>

      {/* Metadata Overview Grid */}
      <div className="glass-card p-5 grid grid-cols-2 md:grid-cols-4 gap-4">
        <div>
          <p className="text-[11px] text-slate-400 uppercase tracking-wider mb-1 font-semibold">Owner</p>
          <p className="text-sm font-medium text-slate-200">{repo.owner}</p>
        </div>
        <div>
          <p className="text-[11px] text-slate-400 uppercase tracking-wider mb-1 font-semibold">Default Branch</p>
          <p className="text-sm font-medium text-slate-200 font-mono">{repo.default_branch}</p>
        </div>
        <div>
          <p className="text-[11px] text-slate-400 uppercase tracking-wider mb-1 font-semibold">Primary Language</p>
          <p className="text-sm font-medium text-slate-200">{repo.language ?? '—'}</p>
        </div>
        <div>
          <p className="text-[11px] text-slate-400 uppercase tracking-wider mb-1 font-semibold">Connected On</p>
          <p className="text-sm font-medium text-slate-200 font-mono text-xs">
            {new Date(repo.created_at).toLocaleDateString()}
          </p>
        </div>
      </div>

      {/* Language Breakdown Bar */}
      {languages.length > 0 && (
        <div className="glass-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Languages Breakdown</h2>
            <span className="text-xs text-slate-400 font-mono">{(totalLangBytes / 1024).toFixed(0)} KB total</span>
          </div>

          <div className="w-full h-2 rounded-full overflow-hidden flex bg-surface-subtle mb-3.5 border border-white/5">
            {languages.map((lang) => (
              <div
                key={lang.name}
                style={{ width: `${lang.percentage}%`, backgroundColor: getLangColor(lang.name) }}
                title={`${lang.name}: ${lang.percentage}%`}
                className="h-full transition-all duration-300"
              />
            ))}
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            {languages.map((lang) => (
              <div key={lang.name} className="flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full inline-block"
                  style={{ backgroundColor: getLangColor(lang.name) }}
                />
                <span className="font-medium text-slate-200">{lang.name}</span>
                <span className="text-slate-400 font-mono text-[11px]">{lang.percentage}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex border-b border-white/[0.08] gap-1 overflow-x-auto scrollbar-hide">
        <button
          type="button"
          onClick={() => handleTabChange('tree')}
          className={`px-4 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 flex items-center gap-2 shrink-0 ${
            activeTab === 'tree'
              ? 'border-brand-500 text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-white/10'
          }`}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          </svg>
          <span>Files & Explorer</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-white/[0.04] text-slate-400 border border-white/5">
            {tree.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('commits')}
          className={`px-4 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 flex items-center gap-2 shrink-0 ${
            activeTab === 'commits'
              ? 'border-brand-500 text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-white/10'
          }`}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <line x1="1.05" y1="12" x2="7" y2="12" />
            <line x1="17.01" y1="12" x2="22.96" y2="12" />
          </svg>
          <span>Commits</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-white/[0.04] text-slate-400 border border-white/5">
            {commits.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('languages')}
          className={`px-4 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 flex items-center gap-2 shrink-0 ${
            activeTab === 'languages'
              ? 'border-brand-500 text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-white/10'
          }`}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="18" y1="20" x2="18" y2="10" />
            <line x1="12" y1="20" x2="12" y2="4" />
            <line x1="6" y1="20" x2="6" y2="14" />
          </svg>
          <span>Languages</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-white/[0.04] text-slate-400 border border-white/5">
            {languages.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('docs')}
          className={`px-4 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 flex items-center gap-2 shrink-0 ${
            activeTab === 'docs'
              ? 'border-brand-500 text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-white/10'
          }`}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
          <span>Generated Docs</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-brand-500/20 text-brand-300 border border-brand-500/30">
            {docArtifacts.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('pipeline')}
          className={`px-4 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 flex items-center gap-2 shrink-0 ${
            activeTab === 'pipeline'
              ? 'border-brand-500 text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-white/10'
          }`}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="4 17 10 11 4 5" />
            <line x1="12" y1="19" x2="20" y2="19" />
          </svg>
          <span>Pipeline</span>
          {pipelineRuns.filter((r) => r.status === 'queued' || r.status === 'running').length > 0 && (
            <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
          )}
          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-white/[0.04] text-slate-400 border border-white/5">
            {pipelineRuns.length}
          </span>
        </button>
      </div>

      {/* Tab Contents */}
      {loadingTab ? (
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
        </div>
      ) : activeTab === 'tree' ? (
        /* 📁 Interactive Directory Explorer */
        <div className="glass-card p-5 sm:p-6 space-y-4">
          <div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </div>
              <input
                type="text"
                placeholder="Filter files by path (e.g. src/App.tsx)…"
                value={treeSearch}
                onChange={(e) => setTreeSearch(e.target.value)}
                className="input-clean w-full pl-9"
              />
            </div>
          </div>

          {!isSearching && (
            <div className="flex items-center gap-1.5 text-xs text-slate-400 bg-surface-subtle px-3 py-2 rounded-lg border border-white/[0.06] font-mono">
              <button
                type="button"
                onClick={() => setCurrentDir('')}
                className="hover:text-brand-300 transition-colors font-semibold text-slate-200"
              >
                root
              </button>
              {dirParts.map((part, index) => {
                const fullPrefix = dirParts.slice(0, index + 1).join('/')
                return (
                  <span key={fullPrefix} className="flex items-center gap-1.5">
                    <span className="text-slate-600">/</span>
                    <button
                      type="button"
                      onClick={() => setCurrentDir(fullPrefix)}
                      className={`hover:text-brand-300 transition-colors ${
                        index === dirParts.length - 1 ? 'font-semibold text-brand-400' : 'text-slate-300'
                      }`}
                    >
                      {part}
                    </button>
                  </span>
                )
              })}
            </div>
          )}

          {currentDirectoryItems.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              {tree.length === 0 ? 'No files found in repository.' : 'Directory is empty.'}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.04] font-mono text-xs max-h-[550px] overflow-y-auto scrollbar-hide">
              {!isSearching && currentDir && (
                <button
                  type="button"
                  onClick={navigateUp}
                  className="w-full py-2.5 px-3 hover:bg-white/[0.03] rounded-lg flex items-center gap-2.5 text-slate-400 hover:text-brand-300 transition-colors text-left font-semibold"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                  </svg>
                  <span>.. (Parent Directory)</span>
                </button>
              )}

              {currentDirectoryItems.map((item) => {
                const displayName = isSearching
                  ? item.path
                  : currentDir
                  ? item.path.slice(currentDir.length + 1)
                  : item.path

                return (
                  <div
                    key={item.path}
                    onClick={() => {
                      if (item.type === 'tree') {
                        setCurrentDir(item.path)
                      } else {
                        setSelectedFilePath(item.path)
                      }
                    }}
                    className="py-2.5 px-3 hover:bg-white/[0.03] rounded-lg flex items-center justify-between group transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      {item.type === 'tree' ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="text-brand-400 shrink-0" aria-hidden="true">
                          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                        </svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400 shrink-0" aria-hidden="true">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                        </svg>
                      )}
                      <span
                        className={`truncate ${
                          item.type === 'tree'
                            ? 'font-semibold text-brand-300 group-hover:text-brand-200'
                            : 'text-slate-300 group-hover:text-white'
                        }`}
                      >
                        {displayName}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 shrink-0 text-slate-400 text-[11px]">
                      {item.type === 'blob' && item.size !== undefined && (
                        <span>{formatBytes(item.size)}</span>
                      )}
                      <span className="font-mono text-slate-500">{item.sha.slice(0, 7)}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : activeTab === 'commits' ? (
        /* 📜 Commit History View */
        <div className="glass-card p-5 sm:p-6">
          {commits.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              No commit history available.
            </div>
          ) : (
            <div className="space-y-3">
              {commits.map((c) => (
                <div
                  key={c.sha}
                  className="p-4 rounded-xl border border-white/[0.06] bg-surface-subtle hover:bg-surface-card hover:border-white/10 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {c.author?.avatar_url ? (
                      <img
                        src={c.author.avatar_url}
                        alt={c.commit.author.name}
                        width={28}
                        height={28}
                        className="w-7 h-7 rounded-full shrink-0 ring-1 ring-white/10 aspect-square object-cover"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-surface-subtle border border-white/10 flex items-center justify-center font-bold text-xs text-slate-300 shrink-0">
                        {c.commit.author.name[0]}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-slate-100 line-clamp-1">
                        {c.commit.message}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        <span className="text-slate-300 font-medium">{c.commit.author.name}</span>
                        {' committed '}
                        <span>
                          {new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(
                            Math.round((new Date(c.commit.author.date).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
                            'day',
                          )}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 sm:self-center">
                    <button
                      type="button"
                      disabled={isRunningAny}
                      onClick={() => openDiagramSelectionModal(c.sha)}
                      className="btn-primary text-xs !py-1 !px-2.5"
                      title="Run pipeline and generate docs for this committed push"
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={activeTriggerSha === c.sha ? 'animate-spin' : ''}
                        aria-hidden="true"
                      >
                        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                      </svg>
                      {activeTriggerSha === c.sha ? 'Building…' : 'Build Docs'}
                    </button>
                    <a
                      href={c.html_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary text-xs !py-1 !px-2.5 font-mono"
                    >
                      {c.sha.slice(0, 7)} ↗
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === 'docs' ? (
        /* 🧠 Generated Documentation View */
        <div className="space-y-6">
          {docVersions.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 glass-card p-4">
              <div className="flex items-center gap-2.5">
                <span className="text-xs text-slate-400 font-medium">Version:</span>
                <select
                  value={selectedVersionId ?? ''}
                  onChange={(e) => {
                    const verId = e.target.value
                    setSelectedVersionId(verId)
                    if (id && verId) {
                      setLoadingDocs(true)
                      api
                        .get<{ success: boolean; data: { version: DocVersionItem; documents: DocArtifactItem[] } }>(
                          `/repositories/${id}/docs/versions/${verId}`,
                        )
                        .then((res) => {
                          setDocArtifacts(res.data.data.documents ?? [])
                          if (res.data.data.documents?.length > 0) {
                            setSelectedArtifactId(res.data.data.documents[0].id)
                          }
                        })
                        .finally(() => setLoadingDocs(false))
                    }
                  }}
                  className="bg-surface-subtle text-slate-200 text-xs rounded-lg px-3 py-1.5 border border-white/10 focus:outline-none focus:border-brand-500 font-mono"
                >
                  {docVersions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.version_number} ({v.commit_sha.slice(0, 7)}) — {new Date(v.created_at || v.published_at).toLocaleDateString()}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => { void handleExportPdf() }}
                  className="btn-primary text-xs !py-1.5 !px-3"
                  title="Export complete documentation snapshot as professional PDF"
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={exportingPdf ? 'animate-spin' : ''}
                    aria-hidden="true"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  {exportingPdf ? 'Exporting PDF…' : 'Export PDF'}
                </button>

                <button
                  type="button"
                  disabled={exportingDocx}
                  onClick={() => { void handleExportDocx() }}
                  className="btn-secondary text-xs !py-1.5 !px-3"
                  title="Download complete documentation snapshot with diagrams as professional Microsoft Word (.docx)"
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={exportingDocx ? 'animate-spin' : ''}
                    aria-hidden="true"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="16" y1="13" x2="8" y2="13" />
                  </svg>
                  {exportingDocx ? 'Generating Word (.DOCX)…' : 'Download Word Document (.DOCX)'}
                </button>

                <button
                  type="button"
                  disabled={isRunningAny}
                  onClick={() => openDiagramSelectionModal()}
                  className="btn-secondary text-xs !py-1.5 !px-3"
                  title="Configure diagram options or rerun documentation build with custom diagram choices"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                  Diagram Settings & Rerun
                </button>

                <button
                  type="button"
                  onClick={() => loadTabData('docs', true)}
                  className="btn-secondary text-xs !py-1.5 !px-3"
                  aria-label="Refresh generated documentation"
                >
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M14 8A6 6 0 1 1 8 2M14 2V8H8" />
                  </svg>
                  Refresh
                </button>
              </div>
            </div>
          )}

          {loadingDocs ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
            </div>
          ) : docArtifacts.length === 0 ? (
            <div className="glass-card p-12 text-center">
              <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-brand-500/10 border border-brand-500/20 text-brand-400 flex items-center justify-center">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                </svg>
              </div>
              <h3 className="text-base font-semibold text-slate-100 mb-1">No Generated Documentation Yet</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto mb-6 leading-relaxed">
                Trigger a documentation build to execute Tree-sitter AST analysis, diagram generation, and markdown artifact compilation.
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isRunningAny}
                  onClick={() => openDiagramSelectionModal()}
                  className="btn-primary"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                  {activeTriggerSha === 'header' ? 'Running Pipeline…' : 'Run Pipeline & Generate Docs'}
                </button>
                <button
                  type="button"
                  onClick={() => loadTabData('docs', true)}
                  className="btn-secondary"
                >
                  Refresh Docs
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
              {/* Artifacts Sidebar */}
              <div className="lg:col-span-1 space-y-2">
                <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 px-1 flex items-center justify-between">
                  <span>Generated Artifacts</span>
                  <span className="px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-300 font-mono text-[10px] border border-brand-500/20">
                    {docArtifacts.length}
                  </span>
                </h3>

                {/* Instant Search Bar */}
                <div className="mb-3 relative">
                  <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  </div>
                  <input
                    type="text"
                    placeholder="Filter artifacts…"
                    value={docsSearchQuery}
                    onChange={(e) => setDocsSearchQuery(e.target.value)}
                    className="input-clean w-full pl-8 !py-1.5 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  {docArtifacts
                    .filter((art) => {
                      if (!docsSearchQuery.trim()) return true
                      const q = docsSearchQuery.toLowerCase()
                      return (
                        art.title.toLowerCase().includes(q) ||
                        art.file_path.toLowerCase().includes(q) ||
                        art.doc_type.toLowerCase().includes(q)
                      )
                    })
                    .map((art) => {
                      const effectiveType =
                        art.doc_type === 'architecture' || art.file_path.includes('architecture')
                          ? 'architecture'
                          : art.doc_type === 'database' || art.file_path.includes('database')
                          ? 'database'
                          : art.doc_type

                      const badgeColor =
                        art.file_path === 'docs/quality.md'
                          ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/20'
                          : effectiveType === 'readme'
                          ? 'bg-blue-500/10 text-blue-300 border-blue-500/20'
                          : effectiveType === 'architecture'
                          ? 'bg-purple-500/10 text-purple-300 border-purple-500/20'
                          : effectiveType === 'api'
                          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                          : effectiveType === 'database'
                          ? 'bg-rose-500/10 text-rose-300 border-rose-500/20'
                          : 'bg-amber-500/10 text-amber-300 border-amber-500/20'

                      return (
                        <button
                          key={art.id}
                          type="button"
                          onClick={() => setSelectedArtifactId(art.id)}
                          className={`w-full text-left p-3 rounded-xl border text-xs transition-all ${
                            selectedArtifactId === art.id
                              ? 'bg-brand-500/10 border-brand-500/40 text-slate-100 font-medium shadow-subtle'
                              : 'bg-surface-card border-white/[0.06] text-slate-400 hover:text-slate-200 hover:border-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className={`font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.2 rounded border ${badgeColor}`}>
                              {effectiveType}
                            </span>
                            {art.model_used && (
                              <span className="text-[10px] text-slate-400 truncate max-w-[100px] font-mono">{art.model_used}</span>
                            )}
                          </div>
                          <p className="font-semibold truncate text-slate-200">{art.title || art.file_path}</p>
                          <p className="text-[10px] text-slate-400 truncate mt-0.5 font-mono">{art.file_path}</p>
                        </button>
                      )
                    })}
                </div>
              </div>

              {/* Artifact Viewer */}
              <div className="lg:col-span-3">
                {(() => {
                  const selectedDoc = docArtifacts.find((d) => d.id === selectedArtifactId) ?? docArtifacts[0]
                  if (!selectedDoc) return null

                  const effectiveDocType =
                    selectedDoc.doc_type === 'architecture' || selectedDoc.file_path.includes('architecture')
                      ? 'architecture'
                      : selectedDoc.doc_type === 'database' || selectedDoc.file_path.includes('database')
                      ? 'database'
                      : selectedDoc.doc_type

                  const badgeColor =
                    effectiveDocType === 'readme'
                      ? 'bg-blue-500/10 text-blue-300 border-blue-500/20'
                      : effectiveDocType === 'architecture'
                      ? 'bg-purple-500/10 text-purple-300 border-purple-500/20'
                      : effectiveDocType === 'api'
                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                      : effectiveDocType === 'database'
                      ? 'bg-rose-500/10 text-rose-300 border-rose-500/20'
                      : 'bg-amber-500/10 text-amber-300 border-amber-500/20'

                  return (
                    <div className="glass-card p-5 sm:p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
                        <div>
                          <div className="flex items-center gap-2 mb-1.5">
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border uppercase font-mono ${badgeColor}`}>
                              {effectiveDocType}
                            </span>
                            <span className="text-xs text-slate-400 font-mono">{selectedDoc.file_path}</span>
                          </div>
                          <h2 className="text-lg font-bold text-slate-100">{selectedDoc.title}</h2>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex items-center gap-1 bg-surface-subtle p-0.5 rounded-lg border border-white/10">
                            <button
                              type="button"
                              onClick={() => setDocViewMode('rendered')}
                              className={`px-2.5 py-1 text-xs rounded-md font-medium transition-all ${
                                docViewMode === 'rendered'
                                  ? 'bg-brand-600 text-white shadow-subtle'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Rendered
                            </button>
                            <button
                              type="button"
                              onClick={() => setDocViewMode('raw')}
                              className={`px-2.5 py-1 text-xs rounded-md font-medium transition-all ${
                                docViewMode === 'raw'
                                  ? 'bg-brand-600 text-white shadow-subtle'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Markdown
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(selectedDoc.content)
                              toast.success('Document copied to clipboard!')
                            }}
                            className="btn-secondary text-xs !py-1.5 !px-2.5"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                            Copy Content
                          </button>
                        </div>
                      </div>

                      {docViewMode === 'rendered' ? (
                        <div className="bg-surface-subtle p-5 sm:p-6 rounded-xl border border-white/[0.06] text-xs sm:text-sm text-slate-200 leading-relaxed max-h-[750px] overflow-y-auto space-y-4">
                          {parseDocSegments(selectedDoc.content).map((segment, idx) => {
                            if (segment.type === 'mermaid') {
                              return (
                                <div key={idx} className="my-6 p-4 rounded-xl border border-white/10 bg-surface-card shadow-subtle">
                                  <div className="flex items-center justify-between pb-2 mb-3 border-b border-white/[0.06]">
                                    <div className="flex items-center gap-2">
                                      <span className="w-2 h-2 rounded-full bg-brand-400" />
                                      <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono">
                                        Embedded Diagram
                                      </span>
                                    </div>
                                    <span className="text-[10px] text-slate-400 font-mono">Mermaid Engine</span>
                                  </div>
                                  <Suspense fallback={
                                    <div className="h-48 flex items-center justify-center text-slate-400 font-mono text-xs">
                                      Loading diagram engine…
                                    </div>
                                  }>
                                    <MermaidRenderer code={segment.content} />
                                  </Suspense>
                                </div>
                              )
                            }
                            return (
                              <div key={idx} className="whitespace-pre-wrap font-sans text-slate-300 leading-relaxed text-xs sm:text-sm">
                                {segment.content}
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <div className="bg-surface-subtle p-5 rounded-xl border border-white/[0.06] font-mono text-xs text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed max-h-[650px] overflow-y-auto">
                          {selectedDoc.content}
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>
            </div>
          )}
        </div>
      ) : activeTab === 'languages' ? (
        /* 📊 Languages Table View */
        <div className="glass-card p-5 sm:p-6">
          <div className="divide-y divide-white/[0.04]">
            {languages.map((lang) => (
              <div key={lang.name} className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: getLangColor(lang.name) }}
                  />
                  <span className="font-semibold text-sm text-slate-200">{lang.name}</span>
                </div>
                <div className="flex items-center gap-6 text-xs sm:text-sm">
                  <span className="text-slate-400 font-mono">{formatBytes(lang.bytes)}</span>
                  <span className="font-bold text-brand-300 w-16 text-right font-mono">
                    {lang.percentage}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : activeTab === 'pipeline' ? (
        /* ⚙️ Pipeline Runs Tab */
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-200">Pipeline Run History</h2>
              <p className="text-xs text-slate-400 mt-0.5">Triggers on push events. Auto-polls active builds every 4 seconds.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isRunningAny || backfillingAll}
                onClick={async () => {
                  if (!id || commits.length === 0) { toast.error('Load commits first'); return }
                  setBackfillingAll(true)
                  let count = 0
                  for (const c of commits) {
                    try {
                      await api.post(`/repositories/${id}/trigger-pipeline`, { commitSha: c.sha })
                      count++
                    } catch { /* skip already-queued */ }
                  }
                  toast.success(`Queued ${count} pipeline run${count !== 1 ? 's' : ''} for existing commits`)
                  setBackfillingAll(false)
                  loadTabData('pipeline', true)
                }}
                className="btn-secondary text-xs !py-1.5 !px-3"
                title="Generate docs for all recent commits in history"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={backfillingAll ? 'animate-spin' : ''}
                  aria-hidden="true"
                >
                  <polygon points="12 2 2 7 12 12 22 7 12 2" />
                  <polyline points="2 17 12 22 22 17" />
                  <polyline points="2 12 12 17 22 12" />
                </svg>
                {backfillingAll ? 'Queuing…' : 'Backfill All Commits'}
              </button>

              <button
                type="button"
                disabled={isRunningAny}
                onClick={() => { void handleTriggerPipeline() }}
                className="btn-primary text-xs !py-1.5 !px-3"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={activeTriggerSha === 'header' ? 'animate-spin' : ''}
                  aria-hidden="true"
                >
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
                {activeTriggerSha === 'header' ? 'Running…' : 'Run Pipeline Now'}
              </button>

              <button
                type="button"
                onClick={() => loadTabData('pipeline', true)}
                className="btn-secondary text-xs !py-1.5 !px-3"
                aria-label="Refresh pipeline history"
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14 8A6 6 0 1 1 8 2M14 2V8H8" />
                </svg>
                Refresh
              </button>
            </div>
          </div>

          {loadingPipeline ? (
            <div className="flex justify-center py-16">
              <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
            </div>
          ) : pipelineRuns.length === 0 ? (
            <div className="glass-card p-12 text-center">
              <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-brand-500/10 border border-brand-500/20 text-brand-400 flex items-center justify-center">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="4 17 10 11 4 5" />
                  <line x1="12" y1="19" x2="20" y2="19" />
                </svg>
              </div>
              <h3 className="text-base font-semibold text-slate-100 mb-1">No Pipeline Runs Yet</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto mb-6 leading-relaxed">
                Pipeline runs trigger on GitHub push webhooks or can be triggered manually above.
              </p>
              <button
                type="button"
                disabled={isRunningAny}
                onClick={() => { void handleTriggerPipeline() }}
                className="btn-primary"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
                Trigger Pipeline Now
              </button>
            </div>
          ) : (
            <div className="glass-card overflow-hidden">
              <table className="w-full text-xs text-left" aria-label="Pipeline run history">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] font-semibold text-slate-400 uppercase tracking-wider bg-surface-subtle">
                    <th className="px-4 py-2.5">Commit</th>
                    <th className="px-4 py-2.5">Branch</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Stage</th>
                    <th className="px-4 py-2.5">Trigger</th>
                    <th className="px-4 py-2.5">Duration</th>
                    <th className="px-4 py-2.5 text-right">Started</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {pipelineRuns.map((run) => (
                    <tr key={run.id} className="hover:bg-white/[0.025] transition-colors">
                      <td className="px-4 py-3 font-mono font-semibold text-brand-300">
                        {run.commit_sha.slice(0, 7)}
                      </td>
                      <td className="px-4 py-3 text-slate-300 font-mono">{run.branch}</td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] font-semibold font-mono uppercase px-2 py-0.5 rounded-full border ${getStageBadge(run.status)}`}>
                          {run.status === 'running' ? (
                            <span className="inline-flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                              {run.status}
                            </span>
                          ) : run.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-300 capitalize">{run.current_stage}</td>
                      <td className="px-4 py-3">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-400 font-mono border border-white/5">
                          {run.trigger_type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-400 font-mono">
                        {run.duration_ms !== null ? `${(run.duration_ms / 1000).toFixed(1)}s` : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-400 text-right font-mono text-[11px]">
                        {new Date(run.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* Selected File Viewer Modal */}
      {selectedFilePath && (
        <Suspense fallback={null}>
          <FileViewerModal
            repoId={repo.id}
            filePath={selectedFilePath}
            onClose={() => setSelectedFilePath(null)}
          />
        </Suspense>
      )}

      {/* Pipeline Diagram Selection & Configuration Modal */}
      {id && diagramModalOpen && (
        <Suspense fallback={null}>
          <PipelineDiagramSelectorModal
            isOpen={diagramModalOpen}
            onClose={() => setDiagramModalOpen(false)}
            repositoryId={id}
            repositoryName={repo?.full_name || repo?.name || 'Repository'}
            commitSha={pendingCommitSha}
            onConfirmBuild={async (cSha, diagramOptions) => {
              await handleTriggerPipeline(cSha, diagramOptions)
            }}
          />
        </Suspense>
      )}
    </div>
  )
}
