import { logger } from '../logger'

export interface GotenbergPdfOptions {
  gotenbergUrl?: string
  timeoutMs?: number
  preferCssPageSize?: boolean
  printBackground?: boolean
  landscape?: boolean
}

const DEFAULT_GOTENBERG_URL = process.env.GOTENBERG_URL || 'https://demo.gotenberg.dev'
const DEFAULT_TIMEOUT_MS = 12_000

/**
 * Converts rich HTML content to a production-grade PDF buffer via external Gotenberg service.
 * Eliminates Chromium memory overhead and browser crashes on the Render container.
 */
export async function renderPdfWithGotenberg(
  htmlContent: string,
  opts?: GotenbergPdfOptions,
): Promise<Buffer | null> {
  const baseUrl = (opts?.gotenbergUrl || process.env.GOTENBERG_URL || DEFAULT_GOTENBERG_URL).replace(/\/+$/, '')
  const endpoint = `${baseUrl}/forms/chromium/convert/html`
  const timeoutMs = opts?.timeoutMs || DEFAULT_TIMEOUT_MS

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    logger.info({ endpoint, htmlLen: htmlContent.length }, 'Delegating PDF rendering to external Gotenberg cluster')

    const formData = new FormData()
    formData.append(
      'files',
      new Blob([htmlContent], { type: 'text/html; charset=utf-8' }),
      'index.html',
    )
    formData.append('preferCssPageSize', opts?.preferCssPageSize !== false ? 'true' : 'false')
    formData.append('printBackground', opts?.printBackground !== false ? 'true' : 'false')
    if (opts?.landscape) {
      formData.append('landscape', 'true')
    }
    formData.append('paperWidth', '8.27')
    formData.append('paperHeight', '11.69')
    formData.append('marginTop', '0.4')
    formData.append('marginBottom', '0.4')
    formData.append('marginLeft', '0.4')
    formData.append('marginRight', '0.4')

    const response = await fetch(endpoint, {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    })

    clearTimeout(timer)

    if (!response.ok) {
      const errText = await response.text().catch(() => '')
      logger.warn(
        { status: response.status, error: errText.slice(0, 300) },
        'Gotenberg returned non-200 status for PDF conversion',
      )
      return null
    }

    const arrayBuf = await response.arrayBuffer()
    const buffer = Buffer.from(arrayBuf)

    // Validate PDF magic header "%PDF-"
    if (buffer.length > 100 && buffer.slice(0, 5).toString('utf8') === '%PDF-') {
      logger.info({ sizeBytes: buffer.length }, 'Gotenberg PDF generated successfully')
      return buffer
    }

    logger.warn({ size: buffer.length }, 'Gotenberg response was not a valid PDF file')
    return null
  } catch (err: any) {
    clearTimeout(timer)
    const isTimeout = err.name === 'AbortError' || err.message?.includes('aborted')
    logger.warn(
      { err: err.message, isTimeout, endpoint },
      'Gotenberg PDF conversion failed or timed out, triggering fallback',
    )
    return null
  }
}
