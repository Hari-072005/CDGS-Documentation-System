import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { api } from '../lib/api'

interface FileContentData {
  file: {
    path: string
    name: string
    size: number
    sha: string
    content: string
    html_url: string
  }
  editUrl: string
}

interface FileViewerModalProps {
  repoId: string
  filePath: string | null
  onClose: () => void
}

function formatBytes(bytes?: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function FileViewerModal({ repoId, filePath, onClose }: FileViewerModalProps) {
  const [data, setData] = useState<FileContentData | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!filePath) return
    setLoading(true)
    api
      .get<{ success: boolean; data: FileContentData }>(
        `/repositories/${repoId}/file?path=${encodeURIComponent(filePath)}`,
      )
      .then((res) => setData(res.data.data))
      .catch(() => {
        toast.error('Failed to load file content.')
        onClose()
      })
      .finally(() => setLoading(false))
  }, [repoId, filePath, onClose])

  // Escape key support
  useEffect(() => {
    if (!filePath) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [filePath, onClose])

  if (!filePath) return null

  const lines = data?.file.content ? data.file.content.split('\n') : []

  function handleCopy() {
    if (!data?.file.content) return
    navigator.clipboard.writeText(data.file.content)
    setCopied(true)
    toast.success('File content copied to clipboard')
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Viewing ${filePath}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 animate-fade-in"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Container */}
      <div className="relative w-full max-w-4xl max-h-[85vh] bg-surface-card rounded-2xl flex flex-col overflow-hidden animate-slide-up shadow-elevated border border-white/10">
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-white/[0.08] bg-surface-subtle">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-center text-slate-300 shrink-0">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-100 font-mono truncate">
                {filePath}
              </h2>
              {data && (
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  {formatBytes(data.file.size)} • {lines.length} lines
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {data?.editUrl && (
              <a
                href={data.editUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary text-xs !py-1 !px-2.5"
              >
                <span>Edit on GitHub</span>
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 12L12 4M12 4H6M12 4V10" />
                </svg>
              </a>
            )}

            <button
              type="button"
              onClick={handleCopy}
              disabled={!data?.file.content}
              className="btn-secondary text-xs !py-1 !px-2.5"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              {copied ? 'Copied' : 'Copy'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-slate-400 hover:text-white transition-colors"
              aria-label="Close"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Content Viewer Body */}
        <div className="flex-1 overflow-y-auto bg-surface-subtle p-4 text-xs font-mono text-slate-200">
          {loading ? (
            <div className="flex justify-center py-16">
              <div className="w-6 h-6 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
            </div>
          ) : !data?.file.content ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              Binary or empty file cannot be previewed directly.
            </div>
          ) : (
            <div className="table w-full select-text border-collapse">
              {lines.map((line, idx) => (
                <div key={idx} className="table-row hover:bg-white/[0.03]">
                  <div className="table-cell text-right pr-4 text-slate-500 select-none w-10 text-[11px] font-mono">
                    {idx + 1}
                  </div>
                  <div className="table-cell whitespace-pre-wrap break-all leading-relaxed pl-2 text-slate-300">
                    {line || ' '}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
