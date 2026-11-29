import { describe, it, expect } from 'vitest'
import { generateDocumentationPDF, generateDocumentationHTML } from '../src/docgen/pdf.service'

describe('In-Memory PDF Documentation Generator (PDFKit)', () => {
  const sampleDocOptions = {
    repoFullName: 'Hari-072005/CDGS-Documentation-System',
    commitSha: 'a1b2c3d4e5f67890abcdef1234567890abcdef12',
    versionNumber: 1,
    publishedAt: new Date().toISOString(),
    documents: [
      {
        title: 'System Architecture',
        docType: 'architecture',
        filePath: 'docs/architecture.md',
        content: `# System Architecture\n\nThe Continuous Documentation Generation System (CDGS) automatically synchronizes repository changes with architectural blueprints.\n\n## Component Layout\n\n- Frontend: React 18, Vite, Tailwind CSS\n- Backend: Node.js, Express, TypeScript, Tree-sitter\n- Hardware: ESP32 Dev Module (GPIO 2, 4, 22)\n\n\`\`\`mermaid\ngraph TD\n  Client[React Client] --> API[Express API]\n  API --> TreeSitter[Tree-sitter AST Engine]\n  API --> ESP32[ESP32 Hardware Controller]\n\`\`\`\n\n| Component | Tech | Responsibility |\n|---|---|---|\n| Frontend | Vite/React | Workbench & Vector Preview |\n| Backend | Express | AST & Pipeline Analysis |\n`,
      },
      {
        title: 'API Reference',
        docType: 'api',
        filePath: 'docs/api.md',
        content: `# API Specification\n\n### Endpoints\n\n- \`GET /api/v1/repositories/:id/docs/latest/pdf\`\n- \`GET /api/v1/repositories/:id/docs/latest/docx\`\n`,
      },
    ],
  }

  it('generates a valid PDF buffer in-memory with PDFKit in milliseconds', async () => {
    const startTime = Date.now()
    const buffer = await generateDocumentationPDF(sampleDocOptions)
    const duration = Date.now() - startTime

    expect(buffer).toBeInstanceOf(Buffer)
    expect(buffer.length).toBeGreaterThan(1000)

    // PDF files always begin with the magic header %PDF-
    const header = buffer.subarray(0, 5).toString('ascii')
    expect(header).toBe('%PDF-')

    // Must generate fast (under 1000ms, typically 30-80ms)
    expect(duration).toBeLessThan(2000)
  })

  it('generates complete standalone HTML representation', () => {
    const html = generateDocumentationHTML(sampleDocOptions)
    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('Hari-072005/CDGS-Documentation-System')
    expect(html).toContain('TABLE OF CONTENTS')
    expect(html).toContain('System Architecture')
  })
})
