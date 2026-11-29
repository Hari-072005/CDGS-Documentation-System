import PDFDocument from 'pdfkit'
import { logger } from '../logger'
import { renderPdfWithGotenberg } from './gotenberg.service'
import { renderDiagramWithKroki } from '../diagrams/kroki.service'

export interface PDFDocItem {
  title: string
  docType: string
  filePath: string
  content: string
}

export interface PDFExportOptions {
  repoFullName: string
  commitSha?: string
  versionNumber: number
  publishedAt?: string
  documents: PDFDocItem[]
}

/**
 * Escapes raw HTML entities in text for HTML preview.
 */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Converts Markdown content to basic HTML for web view and browser print export.
 */
function markdownToHtml(md: string): string {
  const mermaidBlocks: string[] = []
  let processed = (md || '').replace(/```mermaid\s*([\s\S]*?)```/gi, (_, code) => {
    const placeholder = `__CDGS_MERMAID_BLOCK_${mermaidBlocks.length}__`
    mermaidBlocks.push(code.trim())
    return placeholder
  })

  const codeBlocks: Array<{ lang: string; code: string }> = []
  processed = processed.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const placeholder = `__CDGS_CODE_BLOCK_${codeBlocks.length}__`
    codeBlocks.push({ lang: lang || 'text', code: code.trim() })
    return placeholder
  })

  processed = escapeHtml(processed)
  processed = processed.replace(/^&gt;\s?(.*$)/gim, '<blockquote>$1</blockquote>')
  processed = processed
    .replace(/^# (.*$)/gim, '<h1 class="section-title">$1</h1>')
    .replace(/^## (.*$)/gim, '<h2 class="section-heading">$1</h2>')
    .replace(/^### (.*$)/gim, '<h3 class="subsection-heading">$1</h3>')
    .replace(/^#### (.*$)/gim, '<h4 class="sub-subsection-heading">$1</h4>')
  processed = processed
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')

  processed = processed.replace(
    /((?:\|.*?\|\n)+)/g,
    (tableMatch) => {
      const rows = tableMatch.trim().split('\n')
      if (rows.length < 2) return tableMatch
      const isHeaderSep = (row: string) => /^\|(?:\s*:?-+:?\s*\|)+$/.test(row)
      let tableHtml = '<table class="doc-table">\n'
      let inBody = false

      rows.forEach((row, idx) => {
        if (isHeaderSep(row)) {
          tableHtml += '  </thead>\n  <tbody>\n'
          inBody = true
          return
        }
        const cells = row.split('|').slice(1, -1).map((c) => c.trim())
        if (idx === 0) {
          tableHtml += '  <thead>\n    <tr>\n' + cells.map((c) => `      <th>${c}</th>`).join('\n') + '\n    </tr>\n'
        } else {
          tableHtml += '    <tr>\n' + cells.map((c) => `      <td>${c}</td>`).join('\n') + '\n    </tr>\n'
        }
      })

      if (inBody) tableHtml += '  </tbody>\n'
      tableHtml += '</table>\n'
      return tableHtml
    },
  )

  processed = processed.replace(/^\-\s+(.*$)/gim, '<ul><li>$1</li></ul>')
  processed = processed.replace(/<\/ul>\n<ul>/g, '\n')
  processed = processed.replace(/\n\n/g, '<br/>')

  codeBlocks.forEach((b, idx) => {
    const escapedCode = escapeHtml(b.code)
    const replacement = `<pre class="code-block"><code class="language-${b.lang}">${escapedCode}</code></pre>`
    processed = processed.replace(`__CDGS_CODE_BLOCK_${idx}__`, replacement)
  })

  mermaidBlocks.forEach((code, idx) => {
    const safeCode = code.replace(/<\/div>/gi, '').trim()
    const replacement = `<div class="mermaid-container"><div class="mermaid">${safeCode}</div></div>`
    processed = processed.replace(`__CDGS_MERMAID_BLOCK_${idx}__`, replacement)
  })

  return processed
}

/**
 * Converts Markdown content to rich HTML with inlined Kroki SVG diagrams for external PDF generators.
 */
async function markdownToHtmlWithKroki(md: string): Promise<string> {
  const mermaidBlocks: string[] = []
  let processed = (md || '').replace(/```mermaid\s*([\s\S]*?)```/gi, (_, code) => {
    const placeholder = `__CDGS_MERMAID_BLOCK_${mermaidBlocks.length}__`
    mermaidBlocks.push(code.trim())
    return placeholder
  })

  const codeBlocks: Array<{ lang: string; code: string }> = []
  processed = processed.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const placeholder = `__CDGS_CODE_BLOCK_${codeBlocks.length}__`
    codeBlocks.push({ lang: lang || 'text', code: code.trim() })
    return placeholder
  })

  processed = escapeHtml(processed)
  processed = processed.replace(/^&gt;\s?(.*$)/gim, '<blockquote>$1</blockquote>')
  processed = processed
    .replace(/^# (.*$)/gim, '<h1 class="section-title">$1</h1>')
    .replace(/^## (.*$)/gim, '<h2 class="section-heading">$1</h2>')
    .replace(/^### (.*$)/gim, '<h3 class="subsection-heading">$1</h3>')
    .replace(/^#### (.*$)/gim, '<h4 class="sub-subsection-heading">$1</h4>')
  processed = processed
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')

  processed = processed.replace(
    /((?:\|.*?\|\n)+)/g,
    (tableMatch) => {
      const rows = tableMatch.trim().split('\n')
      if (rows.length < 2) return tableMatch
      const isHeaderSep = (row: string) => /^\|(?:\s*:?-+:?\s*\|)+$/.test(row)
      let tableHtml = '<table class="doc-table">\n'
      let inBody = false

      rows.forEach((row, idx) => {
        if (isHeaderSep(row)) {
          tableHtml += '  </thead>\n  <tbody>\n'
          inBody = true
          return
        }
        const cells = row.split('|').slice(1, -1).map((c) => c.trim())
        if (idx === 0) {
          tableHtml += '  <thead>\n    <tr>\n' + cells.map((c) => `      <th>${c}</th>`).join('\n') + '\n    </tr>\n'
        } else {
          tableHtml += '    <tr>\n' + cells.map((c) => `      <td>${c}</td>`).join('\n') + '\n    </tr>\n'
        }
      })

      if (inBody) tableHtml += '  </tbody>\n'
      tableHtml += '</table>\n'
      return tableHtml
    },
  )

  processed = processed.replace(/^\-\s+(.*$)/gim, '<ul><li>$1</li></ul>')
  processed = processed.replace(/<\/ul>\n<ul>/g, '\n')
  processed = processed.replace(/\n\n/g, '<br/>')

  codeBlocks.forEach((b, idx) => {
    const escapedCode = escapeHtml(b.code)
    const replacement = `<pre class="code-block"><code class="language-${b.lang}">${escapedCode}</code></pre>`
    processed = processed.replace(`__CDGS_CODE_BLOCK_${idx}__`, replacement)
  })

  // Pre-render SVG diagrams using Kroki
  for (let idx = 0; idx < mermaidBlocks.length; idx++) {
    const code = mermaidBlocks[idx]
    let svg: string | null = null
    try {
      svg = await renderDiagramWithKroki('mermaid', code, 'svg', { timeoutMs: 4000 })
    } catch {
      svg = null
    }

    const placeholder = `__CDGS_MERMAID_BLOCK_${idx}__`
    if (svg && svg.includes('<svg')) {
      const inlineSvg = `<div class="mermaid-container" style="text-align:center;margin:20px 0;">${svg}</div>`
      processed = processed.replace(placeholder, inlineSvg)
    } else {
      const safeCode = escapeHtml(code)
      const fallbackBox = `<pre class="code-block"><code class="language-mermaid">${safeCode}</code></pre>`
      processed = processed.replace(placeholder, fallbackBox)
    }
  }

  return processed
}

/**
 * Generates standalone HTML representation of the documentation report.
 */
export function generateDocumentationHTML(opts: PDFExportOptions): string {
  const { repoFullName, commitSha, versionNumber, publishedAt, documents } = opts

  const docTypePriority: Record<string, number> = {
    readme: 1,
    architecture: 2,
    api: 3,
    database: 4,
    module: 5,
    other: 6,
  }

  const safeCommit = (commitSha || 'HEAD').slice(0, 7)
  const safeDate = publishedAt
    ? new Date(publishedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : new Date().toLocaleDateString('en-US')

  const sortedDocs = [...(documents || [])].sort((a, b) => {
    const pA = docTypePriority[a.docType] || 99
    const pB = docTypePriority[b.docType] || 99
    return pA - pB
  })

  const tocItems = sortedDocs.map((doc, idx) => ({
    num: idx + 1,
    title: doc.title || doc.filePath,
    type: (doc.docType || 'DOC').toUpperCase(),
    targetId: `section-${idx + 1}`,
  }))

  const bodySections = sortedDocs
    .map((doc, idx) => {
      const sectionHtml = markdownToHtml(doc.content || '')
      return `
      <div class="page-break"></div>
      <section id="section-${idx + 1}" class="doc-section">
        <div class="section-meta-badge">${escapeHtml((doc.docType || 'DOC').toUpperCase())} — ${escapeHtml(doc.filePath || '')}</div>
        ${sectionHtml}
      </section>`
    })
    .join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(repoFullName || 'Repository')} — CDGS Documentation Report</title>
  <style>
    @page { size: A4; margin: 20mm 15mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; background: #fff; line-height: 1.6; font-size: 13px; margin: 0; padding: 0; }
    .cover-page { height: 100vh; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; padding: 40px; background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%); color: #fff; }
    .cover-badge { display: inline-block; padding: 6px 16px; background: rgba(99, 102, 241, 0.2); border: 1px solid rgba(129, 140, 248, 0.4); color: #a5b4fc; border-radius: 20px; font-size: 11px; font-weight: 700; letter-spacing: 1px; margin-bottom: 24px; }
    .cover-title { font-size: 32px; font-weight: 800; margin: 0 0 12px 0; color: #f8fafc; }
    .cover-subtitle { font-size: 16px; color: #94a3b8; margin: 0 0 40px 0; }
    .cover-meta { width: 100%; max-width: 480px; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 12px; padding: 20px; }
    .meta-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.08); font-size: 12px; }
    .meta-row:last-child { border-bottom: none; }
    .meta-label { color: #64748b; font-weight: 500; }
    .meta-value { color: #cbd5e1; font-family: monospace; font-weight: 600; }
    .toc-container { padding: 40px 0; }
    .toc-title { font-size: 20px; font-weight: 700; color: #0f172a; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 20px; }
    .toc-list { list-style: none; padding: 0; margin: 0; }
    .toc-item { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
    .toc-item-title { font-weight: 500; color: #334155; }
    .toc-item-badge { font-size: 10px; background: #e2e8f0; color: #475569; padding: 2px 8px; border-radius: 4px; font-family: monospace; }
    .doc-section { padding: 20px 0; }
    .section-meta-badge { display: inline-block; font-size: 10px; font-family: monospace; font-weight: 600; background: #ede9fe; color: #6d28d9; padding: 3px 8px; border-radius: 4px; margin-bottom: 12px; border: 1px solid #ddd6fe; }
    .section-title { font-size: 22px; font-weight: 700; color: #0f172a; margin-top: 16px; margin-bottom: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    .section-heading { font-size: 16px; font-weight: 600; color: #1e293b; margin-top: 18px; margin-bottom: 8px; }
    .subsection-heading { font-size: 14px; font-weight: 600; color: #334155; margin-top: 14px; margin-bottom: 6px; }
    .code-block { background: #0f172a; color: #f8fafc; padding: 12px 16px; border-radius: 6px; overflow-x: auto; font-family: monospace; font-size: 11px; margin: 12px 0; }
    .doc-table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12px; }
    .doc-table th { background: #f8fafc; border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-weight: 600; }
    .doc-table td { border: 1px solid #e2e8f0; padding: 6px 10px; color: #334155; }
    .doc-table tr:nth-child(even) { background: #f8fafc; }
    .mermaid-container { margin: 20px 0; padding: 16px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; text-align: center; }
    .page-break { page-break-before: always; }
  </style>
</head>
<body>
  <div class="cover-page">
    <div class="cover-badge">CONTINUOUS DOCUMENTATION GENERATION SYSTEM</div>
    <h1 class="cover-title">${escapeHtml(repoFullName || 'Repository Documentation')}</h1>
    <div class="cover-subtitle">Complete Software Architecture & System Documentation Report</div>
    <div class="cover-meta">
      <div class="meta-row"><span class="meta-label">Version:</span><span class="meta-value">v${versionNumber}</span></div>
      <div class="meta-row"><span class="meta-label">Commit SHA:</span><span class="meta-value">${escapeHtml(safeCommit)}</span></div>
      <div class="meta-row"><span class="meta-label">Published At:</span><span class="meta-value">${escapeHtml(safeDate)}</span></div>
      <div class="meta-row"><span class="meta-label">Total Artifacts:</span><span class="meta-value">${sortedDocs.length} Documents</span></div>
    </div>
  </div>
  <div class="page-break"></div>
  <div class="toc-container">
    <h2 class="toc-title">TABLE OF CONTENTS</h2>
    <ul class="toc-list">
      ${tocItems.map((item) => `<li class="toc-item"><span class="toc-item-title">${item.num}. ${escapeHtml(item.title)}</span><span class="toc-item-badge">${escapeHtml(item.type)}</span></li>`).join('\n')}
    </ul>
  </div>
  ${bodySections}
</body>
</html>`
}

/**
 * Generates rich HTML containing pre-rendered Kroki vector SVGs for Gotenberg.
 */
async function generateDocumentationHTMLWithKroki(opts: PDFExportOptions): Promise<string> {
  const { repoFullName, commitSha, versionNumber, publishedAt, documents } = opts

  const docTypePriority: Record<string, number> = {
    readme: 1,
    architecture: 2,
    api: 3,
    database: 4,
    module: 5,
    other: 6,
  }

  const safeCommit = (commitSha || 'HEAD').slice(0, 7)
  const safeDate = publishedAt
    ? new Date(publishedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : new Date().toLocaleDateString('en-US')

  const sortedDocs = [...(documents || [])].sort((a, b) => {
    const pA = docTypePriority[a.docType] || 99
    const pB = docTypePriority[b.docType] || 99
    return pA - pB
  })

  const tocItems = sortedDocs.map((doc, idx) => ({
    num: idx + 1,
    title: doc.title || doc.filePath,
    type: (doc.docType || 'DOC').toUpperCase(),
    targetId: `section-${idx + 1}`,
  }))

  const bodySections: string[] = []
  for (let idx = 0; idx < sortedDocs.length; idx++) {
    const doc = sortedDocs[idx]
    const sectionHtml = await markdownToHtmlWithKroki(doc.content || '')
    bodySections.push(`
      <div class="page-break"></div>
      <section id="section-${idx + 1}" class="doc-section">
        <div class="section-meta-badge">${escapeHtml((doc.docType || 'DOC').toUpperCase())} — ${escapeHtml(doc.filePath || '')}</div>
        ${sectionHtml}
      </section>`)
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(repoFullName || 'Repository')} — CDGS Documentation Report</title>
  <style>
    @page { size: A4; margin: 20mm 15mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; background: #fff; line-height: 1.6; font-size: 13px; margin: 0; padding: 0; }
    .cover-page { height: 100vh; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; padding: 40px; background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%); color: #fff; }
    .cover-badge { display: inline-block; padding: 6px 16px; background: rgba(99, 102, 241, 0.2); border: 1px solid rgba(129, 140, 248, 0.4); color: #a5b4fc; border-radius: 20px; font-size: 11px; font-weight: 700; letter-spacing: 1px; margin-bottom: 24px; }
    .cover-title { font-size: 32px; font-weight: 800; margin: 0 0 12px 0; color: #f8fafc; }
    .cover-subtitle { font-size: 16px; color: #94a3b8; margin: 0 0 40px 0; }
    .cover-meta { width: 100%; max-width: 480px; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 12px; padding: 20px; }
    .meta-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.08); font-size: 12px; }
    .meta-row:last-child { border-bottom: none; }
    .meta-label { color: #64748b; font-weight: 500; }
    .meta-value { color: #cbd5e1; font-family: monospace; font-weight: 600; }
    .toc-container { padding: 40px 0; }
    .toc-title { font-size: 20px; font-weight: 700; color: #0f172a; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 20px; }
    .toc-list { list-style: none; padding: 0; margin: 0; }
    .toc-item { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
    .toc-item-title { font-weight: 500; color: #334155; }
    .toc-item-badge { font-size: 10px; background: #e2e8f0; color: #475569; padding: 2px 8px; border-radius: 4px; font-family: monospace; }
    .doc-section { padding: 20px 0; }
    .section-meta-badge { display: inline-block; font-size: 10px; font-family: monospace; font-weight: 600; background: #ede9fe; color: #6d28d9; padding: 3px 8px; border-radius: 4px; margin-bottom: 12px; border: 1px solid #ddd6fe; }
    .section-title { font-size: 22px; font-weight: 700; color: #0f172a; margin-top: 16px; margin-bottom: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    .section-heading { font-size: 16px; font-weight: 600; color: #1e293b; margin-top: 18px; margin-bottom: 8px; }
    .subsection-heading { font-size: 14px; font-weight: 600; color: #334155; margin-top: 14px; margin-bottom: 6px; }
    .code-block { background: #0f172a; color: #f8fafc; padding: 12px 16px; border-radius: 6px; overflow-x: auto; font-family: monospace; font-size: 11px; margin: 12px 0; }
    .doc-table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12px; }
    .doc-table th { background: #f8fafc; border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-weight: 600; }
    .doc-table td { border: 1px solid #e2e8f0; padding: 6px 10px; color: #334155; }
    .doc-table tr:nth-child(even) { background: #f8fafc; }
    .mermaid-container { margin: 20px 0; padding: 16px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; text-align: center; }
    .mermaid-container svg { max-width: 100%; height: auto; }
    .page-break { page-break-before: always; }
  </style>
</head>
<body>
  <div class="cover-page">
    <div class="cover-badge">CONTINUOUS DOCUMENTATION GENERATION SYSTEM</div>
    <h1 class="cover-title">${escapeHtml(repoFullName || 'Repository Documentation')}</h1>
    <div class="cover-subtitle">Complete Software Architecture & System Documentation Report</div>
    <div class="cover-meta">
      <div class="meta-row"><span class="meta-label">Version:</span><span class="meta-value">v${versionNumber}</span></div>
      <div class="meta-row"><span class="meta-label">Commit SHA:</span><span class="meta-value">${escapeHtml(safeCommit)}</span></div>
      <div class="meta-row"><span class="meta-label">Published At:</span><span class="meta-value">${escapeHtml(safeDate)}</span></div>
      <div class="meta-row"><span class="meta-label">Total Artifacts:</span><span class="meta-value">${sortedDocs.length} Documents</span></div>
    </div>
  </div>
  <div class="page-break"></div>
  <div class="toc-container">
    <h2 class="toc-title">TABLE OF CONTENTS</h2>
    <ul class="toc-list">
      ${tocItems.map((item) => `<li class="toc-item"><span class="toc-item-title">${item.num}. ${escapeHtml(item.title)}</span><span class="toc-item-badge">${escapeHtml(item.type)}</span></li>`).join('\n')}
    </ul>
  </div>
  ${bodySections.join('\n')}
</body>
</html>`
}

/**
 * Generates PDF report buffer using in-memory PDFKit engine.
 * Fast, stateless, and 100% resilient on memory-constrained hosting.
 */
async function generatePdfViaPdfKit(opts: PDFExportOptions): Promise<Buffer> {
  const { repoFullName, commitSha, versionNumber, publishedAt, documents } = opts

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 50, bottom: 50, left: 50, right: 50 },
        bufferPages: true,
        autoFirstPage: true,
      })

      const chunks: Buffer[] = []
      doc.on('data', (chunk) => chunks.push(chunk))
      doc.on('end', () => {
        const buffer = Buffer.concat(chunks)
        resolve(buffer)
      })
      doc.on('error', (err) => {
        logger.error({ err, repoFullName }, 'PDFKit generation error')
        reject(err)
      })

      const pageWidth = doc.page.width
      const pageHeight = doc.page.height
      const contentWidth = pageWidth - 100
      const safeCommit = (commitSha || 'HEAD').slice(0, 7)

      // ==========================================
      // 1. EXECUTIVE COVER PAGE
      // ==========================================
      doc.rect(0, 0, pageWidth, pageHeight).fill('#0f172a')

      doc.fontSize(10).font('Helvetica-Bold').fillColor('#818cf8')
      doc.text('CONTINUOUS DOCUMENTATION GENERATION SYSTEM (CDGS)', 50, 180, {
        align: 'center',
        width: contentWidth,
        characterSpacing: 1.5,
      })

      doc.moveDown(1.5)
      doc.fontSize(28).font('Helvetica-Bold').fillColor('#ffffff')
      doc.text(repoFullName || 'Repository Documentation', {
        align: 'center',
        width: contentWidth,
      })

      doc.moveDown(0.8)
      doc.fontSize(13).font('Helvetica').fillColor('#94a3b8')
      doc.text('Complete Software Architecture & System Documentation Report', {
        align: 'center',
        width: contentWidth,
      })

      const metaBoxY = 400
      doc.roundedRect(80, metaBoxY, pageWidth - 160, 140, 8).fillAndStroke('#1e293b', '#334155')

      const dateStr = publishedAt
        ? new Date(publishedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
        : new Date().toLocaleDateString('en-US')

      doc.fillColor('#94a3b8').fontSize(10).font('Helvetica')
      doc.text('Version:', 110, metaBoxY + 22)
      doc.fillColor('#ffffff').font('Helvetica-Bold').text(`v${versionNumber}`, 250, metaBoxY + 22)

      doc.fillColor('#94a3b8').font('Helvetica').text('Commit SHA:', 110, metaBoxY + 48)
      doc.fillColor('#38bdf8').font('Courier-Bold').text(safeCommit, 250, metaBoxY + 48)

      doc.fillColor('#94a3b8').font('Helvetica').text('Published Date:', 110, metaBoxY + 74)
      doc.fillColor('#ffffff').font('Helvetica-Bold').text(dateStr, 250, metaBoxY + 74)

      doc.fillColor('#94a3b8').font('Helvetica').text('Total Artifacts:', 110, metaBoxY + 100)
      doc.fillColor('#34d399').font('Helvetica-Bold').text(`${(documents || []).length} Documentation Files`, 250, metaBoxY + 100)

      // ==========================================
      // 2. TABLE OF CONTENTS PAGE
      // ==========================================
      doc.addPage()
      doc.rect(0, 0, pageWidth, pageHeight).fill('#ffffff')

      doc.fillColor('#0f172a').fontSize(20).font('Helvetica-Bold')
      doc.text('TABLE OF CONTENTS', 50, 50)
      doc.moveTo(50, 78).lineTo(pageWidth - 50, 78).lineWidth(1.5).strokeColor('#e2e8f0').stroke()

      doc.moveDown(1.5)

      const docTypePriority: Record<string, number> = {
        readme: 1,
        architecture: 2,
        api: 3,
        database: 4,
        module: 5,
        other: 6,
      }

      const sortedDocs = [...(documents || [])].sort((a, b) => {
        const pA = docTypePriority[a.docType] || 99
        const pB = docTypePriority[b.docType] || 99
        return pA - pB
      })

      let tocY = 95
      sortedDocs.forEach((d, idx) => {
        doc.fontSize(11).font('Helvetica-Bold').fillColor('#1e293b')
        doc.text(`${idx + 1}. ${d.title || d.filePath}`, 50, tocY, { width: 360 })

        doc.fontSize(9).font('Courier-Bold').fillColor('#6366f1')
        doc.text(`[${(d.docType || 'DOC').toUpperCase()}]`, pageWidth - 140, tocY, { align: 'right', width: 90 })

        tocY += 26
      })

      // ==========================================
      // 3. DOCUMENTATION CONTENT SECTIONS
      // ==========================================
      for (let i = 0; i < sortedDocs.length; i++) {
        const d = sortedDocs[i]
        doc.addPage()

        doc.roundedRect(50, 48, 120, 18, 4).fillAndStroke('#ede9fe', '#c4b5fd')
        doc.fillColor('#6d28d9').fontSize(9).font('Courier-Bold')
        doc.text((d.docType || 'DOCUMENT').toUpperCase(), 55, 53, { width: 110, align: 'center' })

        doc.fillColor('#64748b').fontSize(10).font('Courier')
        doc.text(d.filePath || '', 180, 53)

        doc.fillColor('#0f172a').fontSize(20).font('Helvetica-Bold')
        doc.text(d.title || d.filePath || `Section ${i + 1}`, 50, 76, { width: contentWidth })
        doc.moveTo(50, 102).lineTo(pageWidth - 50, 102).lineWidth(1).strokeColor('#e2e8f0').stroke()

        doc.y = 115

        const rawLines = (d.content || '').split('\n')
        let inCode = false
        let codeBuffer: string[] = []
        let isMermaid = false

        for (let j = 0; j < rawLines.length; j++) {
          const line = rawLines[j]

          if (line.trim().startsWith('```mermaid')) {
            inCode = true
            isMermaid = true
            codeBuffer = []
            continue
          }

          if (line.trim().startsWith('```')) {
            if (inCode) {
              const codeText = codeBuffer.join('\n')
              const isDiag = isMermaid
              inCode = false
              isMermaid = false
              codeBuffer = []

              if (doc.y > pageHeight - 120) doc.addPage()

              if (isDiag) {
                doc.moveDown(0.5)
                doc.rect(50, doc.y, contentWidth, 20).fill('#e0e7ff')
                doc.fillColor('#3730a3').fontSize(9).font('Helvetica-Bold')
                doc.text('📊 ARCHITECTURE DIAGRAM SPECIFICATION (MERMAID)', 60, doc.y - 15)
              }

              const blockY = doc.y + 4
              const estimatedLines = Math.min(codeText.split('\n').length, 25)
              const boxHeight = Math.min(estimatedLines * 11 + 16, 220)

              doc.roundedRect(50, blockY, contentWidth, boxHeight, 6).fill('#0f172a')
              doc.fillColor('#f8fafc').fontSize(8).font('Courier')
              doc.text(codeText.slice(0, 1500), 60, blockY + 10, {
                width: contentWidth - 20,
                lineBreak: true,
              })
              doc.y = blockY + boxHeight + 10
            } else {
              inCode = true
              isMermaid = false
              codeBuffer = []
            }
            continue
          }

          if (inCode) {
            codeBuffer.push(line)
            continue
          }

          if (doc.y > pageHeight - 70) {
            doc.addPage()
          }

          if (line.startsWith('# ')) {
            doc.moveDown(0.8)
            doc.fillColor('#0f172a').fontSize(16).font('Helvetica-Bold')
            doc.text(line.replace('# ', '').trim(), { width: contentWidth })
            doc.moveDown(0.3)
          } else if (line.startsWith('## ')) {
            doc.moveDown(0.6)
            doc.fillColor('#1e293b').fontSize(13).font('Helvetica-Bold')
            doc.text(line.replace('## ', '').trim(), { width: contentWidth })
            doc.moveDown(0.3)
          } else if (line.startsWith('### ')) {
            doc.moveDown(0.4)
            doc.fillColor('#334155').fontSize(11).font('Helvetica-Bold')
            doc.text(line.replace('### ', '').trim(), { width: contentWidth })
            doc.moveDown(0.2)
          } else if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
            doc.fillColor('#334155').fontSize(9.5).font('Helvetica')
            doc.text(`•  ${line.replace(/^[\s\-*]+/, '').trim()}`, {
              indent: 12,
              width: contentWidth - 12,
              lineGap: 2,
            })
          } else if (line.trim().startsWith('>')) {
            doc.moveDown(0.3)
            const quoteY = doc.y
            doc.fillColor('#4338ca').fontSize(9.5).font('Helvetica-Oblique')
            doc.text(line.replace(/^>\s?/, '').trim(), 65, quoteY, { width: contentWidth - 25 })
            doc.rect(52, quoteY, 3, doc.y - quoteY).fill('#6366f1')
            doc.moveDown(0.3)
          } else if (line.trim().startsWith('|')) {
            const cells = line.split('|').slice(1, -1).map((c) => c.trim())
            if (!/^:?-+:?$/.test(cells[0] || '')) {
              doc.fillColor('#1e293b').fontSize(8.5).font('Courier')
              doc.text(cells.join('  |  '), { width: contentWidth })
            }
          } else if (line.trim().length > 0) {
            doc.fillColor('#334155').fontSize(9.5).font('Helvetica')
            doc.text(line.trim(), {
              width: contentWidth,
              lineGap: 3,
            })
          } else {
            doc.moveDown(0.3)
          }
        }
      }

      // ==========================================
      // 4. ADD RUNNING FOOTERS TO ALL PAGES
      // ==========================================
      const range = doc.bufferedPageRange()
      for (let p = 1; p < range.count; p++) {
        doc.switchToPage(p)
        doc.moveTo(50, pageHeight - 35).lineTo(pageWidth - 50, pageHeight - 35).lineWidth(0.5).strokeColor('#e2e8f0').stroke()
        doc.fillColor('#94a3b8').fontSize(8).font('Helvetica')
        doc.text(`CDGS Documentation Report — ${repoFullName} (v${versionNumber})`, 50, pageHeight - 28)
        doc.text(`Page ${p + 1} of ${range.count}`, pageWidth - 150, pageHeight - 28, { align: 'right', width: 100 })
      }

      doc.end()
    } catch (err) {
      logger.error({ err, repoFullName }, 'Failed to generate PDF with PDFKit')
      reject(err)
    }
  })
}

/**
 * Generates high-quality professional PDF report buffer.
 * 
 * Strategy:
 * 1. Attempts external Gotenberg rendering using rich HTML with embedded Kroki vector SVGs.
 * 2. If Gotenberg is unconfigured, unreachable, or times out, immediately falls back to in-memory PDFKit.
 * 3. Never spawns headless Chrome/Puppeteer in the Node process, keeping RAM < 15MB.
 */
export async function generateDocumentationPDF(opts: PDFExportOptions): Promise<Buffer> {
  const { repoFullName, versionNumber, documents } = opts

  logger.info(
    { repoFullName, versionNumber, count: (documents || []).length },
    'Generating documentation PDF report with external service & in-memory fallback',
  )

  // 1. In test environment, skip external network call to ensure fast, deterministic tests
  const isTestEnv = Boolean(process.env.VITEST || process.env.NODE_ENV === 'test')
  if (!isTestEnv || process.env.GOTENBERG_TEST) {
    try {
      const html = await generateDocumentationHTMLWithKroki(opts)
      const gotenbergPdf = await renderPdfWithGotenberg(html, {
        timeoutMs: 8000,
        printBackground: true,
      })

      if (gotenbergPdf && gotenbergPdf.length > 100) {
        logger.info({ repoFullName, sizeBytes: gotenbergPdf.length }, 'Documentation PDF successfully rendered via Gotenberg')
        return gotenbergPdf
      }
    } catch (gotenbergErr: any) {
      logger.warn({ err: gotenbergErr?.message }, 'Gotenberg rendering unavailable, falling back to in-memory PDFKit')
    }
  }

  // 2. Seamless local in-memory fallback via PDFKit
  logger.info({ repoFullName }, 'Generating PDF via high-performance in-memory PDFKit engine')
  const pdfBuffer = await generatePdfViaPdfKit(opts)
  logger.info({ repoFullName, sizeBytes: pdfBuffer.length }, 'Documentation PDF generated successfully via PDFKit')
  return pdfBuffer
}
