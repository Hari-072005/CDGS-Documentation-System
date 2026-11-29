import { logger } from '../logger'

export type SupportedKrokiType =
  | 'mermaid'
  | 'plantuml'
  | 'graphviz'
  | 'c4plantuml'
  | 'c4'
  | 'erd'
  | 'blockdiag'
  | 'nomnoml'

export interface KrokiRenderOptions {
  timeoutMs?: number
  retries?: number
  krokiBaseUrl?: string
}

const DEFAULT_KROKI_URL = process.env.KROKI_URL || 'https://kroki.io'
const DEFAULT_TIMEOUT_MS = 8_000
const DEFAULT_RETRIES = 1

/**
 * Maps input diagram type name to official Kroki endpoint identifier.
 */
export function normalizeKrokiDiagramType(diagramType: string): string {
  const norm = diagramType.toLowerCase().trim().replace(/[^a-z0-9]/g, '')
  if (norm.includes('c4')) return 'c4plantuml'
  if (norm.includes('plantuml') || norm === 'puml') return 'plantuml'
  if (norm.includes('graphviz') || norm === 'dot') return 'graphviz'
  if (norm.includes('erd')) return 'erd'
  if (norm.includes('blockdiag')) return 'blockdiag'
  if (norm.includes('nomnoml')) return 'nomnoml'
  return 'mermaid'
}

/**
 * Renders diagram source code into vector SVG or high-resolution PNG using external Kroki service.
 * Offloads compute-heavy rendering completely from Node.js backend.
 */
export async function renderDiagramWithKroki(
  diagramType: string,
  sourceCode: string,
  format: 'svg',
  opts?: KrokiRenderOptions,
): Promise<string | null>
export async function renderDiagramWithKroki(
  diagramType: string,
  sourceCode: string,
  format: 'png',
  opts?: KrokiRenderOptions,
): Promise<Buffer | null>
export async function renderDiagramWithKroki(
  diagramType: string,
  sourceCode: string,
  format: 'svg' | 'png',
  opts?: KrokiRenderOptions,
): Promise<string | Buffer | null> {
  if (!sourceCode || !sourceCode.trim()) {
    return null
  }

  const krokiType = normalizeKrokiDiagramType(diagramType)
  const baseUrl = (opts?.krokiBaseUrl || process.env.KROKI_URL || DEFAULT_KROKI_URL).replace(/\/+$/, '')
  const endpoint = `${baseUrl}/${krokiType}/${format}`
  const timeoutMs = opts?.timeoutMs || DEFAULT_TIMEOUT_MS
  const maxAttempts = (opts?.retries ?? DEFAULT_RETRIES) + 1

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    try {
      logger.debug(
        { krokiType, format, endpoint, attempt, codeLen: sourceCode.length },
        'Requesting external diagram render from Kroki',
      )

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          Accept: format === 'svg' ? 'image/svg+xml, text/plain' : 'image/png',
        },
        body: sourceCode.trim(),
        signal: controller.signal,
      })

      clearTimeout(timer)

      if (!response.ok) {
        const errorText = await response.text().catch(() => '')
        logger.warn(
          { status: response.status, krokiType, format, attempt, error: errorText.slice(0, 300) },
          'Kroki rendering returned non-200 response',
        )
        if (attempt < maxAttempts) continue
        return null
      }

      if (format === 'svg') {
        const svgText = await response.text()
        if (svgText.includes('<svg') && svgText.length > 50) {
          logger.debug({ krokiType, length: svgText.length }, 'Kroki SVG render successful')
          return svgText
        }
        logger.warn({ krokiType, snippet: svgText.slice(0, 100) }, 'Kroki response did not contain valid SVG element')
      } else {
        const arrayBuf = await response.arrayBuffer()
        const buffer = Buffer.from(arrayBuf)
        // Check PNG magic bytes 0x89, 0x50, 0x4e, 0x47
        if (
          buffer.length > 8 &&
          buffer[0] === 0x89 &&
          buffer[1] === 0x50 &&
          buffer[2] === 0x4e &&
          buffer[3] === 0x47
        ) {
          logger.debug({ krokiType, sizeBytes: buffer.length }, 'Kroki PNG render successful')
          return buffer
        }
        logger.warn({ krokiType, size: buffer.length }, 'Kroki response did not contain valid PNG magic header')
      }
    } catch (err: any) {
      clearTimeout(timer)
      const isTimeout = err.name === 'AbortError' || err.message?.includes('aborted')
      logger.warn(
        { err: err.message, krokiType, attempt, isTimeout },
        'Kroki rendering request failed or timed out',
      )
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 200 * attempt))
      }
    }
  }

  return null
}

/**
 * Convenient helper to render Mermaid diagram directly to vector SVG via Kroki.
 */
export async function renderMermaidSvg(sourceCode: string): Promise<string | null> {
  return renderDiagramWithKroki('mermaid', sourceCode, 'svg')
}

/**
 * Convenient helper to render Mermaid diagram directly to PNG image buffer via Kroki.
 */
export async function renderMermaidPng(sourceCode: string): Promise<Buffer | null> {
  return renderDiagramWithKroki('mermaid', sourceCode, 'png')
}
