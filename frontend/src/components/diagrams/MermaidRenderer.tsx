import { useEffect, useRef, useState } from 'react'

export interface RenderError {
  line?: number | string
  message: string
  raw?: string
}

interface MermaidRendererProps {
  code: string
  onSvgReady?: (svgString: string) => void
  onErrorChange?: (hasError: boolean) => void
}

let mermaidPromise: Promise<typeof import('mermaid')> | null = null

async function getMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((m) => {
      m.default.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'dark',
        themeVariables: {
          darkMode: true,
          background: '#0f0f23',
          mainBkg: '#16162e',
          primaryColor: '#6366f1',
          primaryTextColor: '#f8fafc',
          primaryBorderColor: '#818cf8',
          lineColor: '#94a3b8',
          secondaryColor: '#1e1b4b',
          tertiaryColor: '#1a1a3e',
          nodeBorder: '#6366f1',
          clusterBkg: '#12122a',
          clusterBorder: '#312e81',
          titleColor: '#e2e8f0',
          edgeLabelBackground: '#1e1b4b',
        },
        fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
        suppressErrorRendering: true,
      })
      return m
    })
  }
  return mermaidPromise
}

/**
 * Parses user-friendly error details from Mermaid error output.
 */
function extractMermaidError(err: unknown): RenderError {
  const errMsg = err instanceof Error ? err.message : String(err)
  let line: number | string | undefined

  // Attempt to extract line number: e.g., "Parse error on line 8:" or "line: 8"
  const lineMatch = errMsg.match(/line\s*[:#]?\s*(\d+)/i) || errMsg.match(/on line\s*(\d+)/i)
  if (lineMatch?.[1]) {
    line = lineMatch[1]
  }

  // Clean error message without messy stack trace or huge internal mermaid dumps
  let cleanMsg = errMsg
  if (cleanMsg.includes('Parse error on line')) {
    cleanMsg = cleanMsg.split('\n')[0]
  }

  return {
    line,
    message: cleanMsg,
    raw: errMsg,
  }
}

/**
 * Isolated Mermaid.js Diagram Renderer component.
 *
 * - Dynamically loads Mermaid.js and diagram engines on-demand to optimize bundle size and FCP/LCP.
 * - Renders Mermaid syntax into SVG dynamically.
 * - Handles errors gracefully without crashing the UI or React tree.
 * - Configured with strict security policies to prevent script injection.
 * - Supports zoom in/out, pan, reset, and SVG export.
 */
export default function MermaidRenderer({
  code,
  onSvgReady,
  onErrorChange,
}: MermaidRendererProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [svgContent, setSvgContent] = useState<string>('')
  const [renderError, setRenderError] = useState<RenderError | null>(null)
  const [isRendering, setIsRendering] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [isFullscreen, setIsFullscreen] = useState(false)

  // Zoom controls
  const handleZoomIn = () => setZoom((z) => Math.min(z + 0.2, 3))
  const handleZoomOut = () => setZoom((z) => Math.max(z - 0.2, 0.4))
  const handleZoomReset = () => setZoom(1)

  useEffect(() => {
    const trimmed = code.trim()
    if (!trimmed) {
      setSvgContent('')
      setRenderError(null)
      onErrorChange?.(false)
      onSvgReady?.('')
      return
    }

    let isCancelled = false
    setIsRendering(true)

    const renderDiagram = async () => {
      const renderId = `mermaid-render-${Math.random().toString(36).slice(2, 9)}`

      try {
        const { default: mermaid } = await getMermaid()

        if (isCancelled) return

        // Validate syntax with parse
        await mermaid.parse(trimmed)

        // Render to SVG
        const { svg } = await mermaid.render(renderId, trimmed)

        if (!isCancelled) {
          setSvgContent(svg)
          setRenderError(null)
          onErrorChange?.(false)
          onSvgReady?.(svg)
        }
      } catch (err: unknown) {
        if (!isCancelled) {
          const parsedErr = extractMermaidError(err)
          setRenderError(parsedErr)
          onErrorChange?.(true)
        }
      } finally {
        if (!isCancelled) {
          setIsRendering(false)
        }
        // Clean up temporary DOM elements created by mermaid if any
        const tempEl = document.getElementById(renderId)
        if (tempEl?.parentNode) {
          tempEl.parentNode.removeChild(tempEl)
        }
        const tempDiv = document.getElementById(`d${renderId}`)
        if (tempDiv?.parentNode) {
          tempDiv.parentNode.removeChild(tempDiv)
        }
      }
    }

    renderDiagram()

    return () => {
      isCancelled = true
    }
  }, [code, onErrorChange, onSvgReady])

  return (
    <div
      className={`relative flex flex-col h-full bg-surface-100 rounded-2xl border border-white/8 overflow-hidden transition-all duration-200 ${
        isFullscreen ? 'fixed inset-4 z-50 shadow-2xl bg-surface/95 backdrop-blur-xl' : ''
      }`}
    >
      {/* Top status & controls bar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/8 bg-surface-50/50 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              renderError
                ? 'bg-rose-500 animate-pulse'
                : isRendering
                ? 'bg-amber-400 animate-spin'
                : svgContent
                ? 'bg-emerald-400'
                : 'bg-slate-400'
            }`}
          />
          <span className="text-xs font-medium text-slate-300">
            {renderError ? 'Syntax Error' : isRendering ? 'Rendering...' : 'Live Diagram Preview'}
          </span>
          {renderError && renderError.line && (
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
              Line {renderError.line}
            </span>
          )}
        </div>

        {/* Zoom & View Toolbar */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleZoomOut}
            title="Zoom Out"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-white/5 text-xs transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
              <line x1="8" y1="11" x2="14" y2="11" />
            </svg>
          </button>

          <button
            type="button"
            onClick={handleZoomReset}
            title="Reset Zoom"
            className="px-2 py-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/5 border border-white/5 text-xs font-mono transition-colors"
          >
            {Math.round(zoom * 100)}%
          </button>

          <button
            type="button"
            onClick={handleZoomIn}
            title="Zoom In"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-white/5 text-xs transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
              <line x1="11" y1="8" x2="11" y2="14" />
              <line x1="8" y1="11" x2="14" y2="11" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-white/5 text-xs transition-colors ml-1"
          >
            {isFullscreen ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Main Diagram Canvas */}
      <div
        ref={containerRef}
        className="flex-1 relative overflow-auto p-6 flex items-center justify-center min-h-[380px] bg-gradient-to-b from-surface-200/50 to-surface-100/50"
      >
        {renderError ? (
          <div className="max-w-md w-full p-6 rounded-2xl bg-rose-950/40 border border-rose-500/30 text-rose-200 shadow-xl backdrop-blur-md animate-fade-in">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-slate-100 text-sm mb-1">
                  Unable to render diagram
                </h3>
                <p className="text-xs text-slate-300 mb-3">
                  Please check your Mermaid syntax.
                </p>
                {renderError.line && (
                  <div className="text-xs font-mono text-rose-300 bg-rose-950/60 p-2 rounded-lg border border-rose-500/20 mb-2">
                    Line: {renderError.line}
                  </div>
                )}
                <div className="text-xs font-mono text-slate-300 bg-black/40 p-2.5 rounded-lg border border-white/5 break-words">
                  Error: {renderError.message}
                </div>
              </div>
            </div>
          </div>
        ) : svgContent ? (
          <div
            className="w-full h-full flex items-center justify-center transition-transform duration-150 origin-center"
            style={{ transform: `scale(${zoom})` }}
            dangerouslySetInnerHTML={{ __html: svgContent }}
          />
        ) : (
          <div className="text-center p-8 text-slate-400">
            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-white/5 flex items-center justify-center text-slate-400">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="20" x2="18" y2="10" />
                <line x1="12" y1="20" x2="12" y2="4" />
                <line x1="6" y1="20" x2="6" y2="14" />
              </svg>
            </div>
            <p className="text-sm font-medium text-slate-300">Diagram canvas is empty</p>
            <p className="text-xs text-slate-400 mt-1">
              Select a diagram template or type Mermaid code to generate preview.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
