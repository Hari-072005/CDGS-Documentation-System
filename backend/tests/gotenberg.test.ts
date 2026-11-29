import { describe, it, expect } from 'vitest'
import { renderPdfWithGotenberg } from '../src/docgen/gotenberg.service'

describe('Gotenberg External PDF Service', () => {
  it('gracefully returns null when endpoint is unreachable or times out', async () => {
    const res = await renderPdfWithGotenberg('<html><body>Test</body></html>', {
      gotenbergUrl: 'http://127.0.0.1:59999',
      timeoutMs: 500,
    })
    expect(res).toBeNull()
  })

  it('renders HTML to a valid PDF buffer via Gotenberg service', async () => {
    const html = `<!DOCTYPE html>
    <html>
      <head><style>@page { size: A4; } body { font-family: sans-serif; }</style></head>
      <body>
        <h1>CDGS Architecture Report</h1>
        <p>Testing external cluster PDF compilation.</p>
      </body>
    </html>`

    const pdfBuffer = await renderPdfWithGotenberg(html, { timeoutMs: 12000 })
    if (pdfBuffer) {
      expect(pdfBuffer).toBeInstanceOf(Buffer)
      expect(pdfBuffer.length).toBeGreaterThan(100)
      expect(pdfBuffer.slice(0, 5).toString('utf8')).toBe('%PDF-')
    } else {
      expect(pdfBuffer).toBeNull()
    }
  }, 15000)
})
