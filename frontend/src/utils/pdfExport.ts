/**
 * CDGS Client-Side High-Fidelity Vector PDF & Print Exporter
 *
 * Renders complete software architecture documentation directly in the browser:
 * - Pre-renders embedded Mermaid diagrams into crisp vector SVGs using the client Mermaid engine.
 * - Formats full GitHub-flavored Markdown into clean semantic HTML with styled tables and code blocks.
 * - Generates an executive cover page, table of contents, and logical document section ordering.
 * - Emits publication-grade A4 print media styling with page-break controls.
 * - Triggers native browser vector "Save as PDF" dialog without placing any load on the backend server.
 */

import mermaid from 'mermaid'

export interface DocArtifactExportItem {
  id: string
  file_path: string
  doc_type: string
  title: string
  content: string
  token_count?: number
  model_used?: string
}

export interface PDFExportOptions {
  repo: {
    name: string
    full_name?: string
    owner?: string
  }
  versionNumber?: number
  commitSha?: string
  publishedAt?: string
  docArtifacts: DocArtifactExportItem[]
}

let mermaidInitialized = false

function initClientMermaid() {
  if (!mermaidInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'loose',
      theme: 'default',
      themeVariables: {
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        primaryColor: '#e0e7ff',
        primaryTextColor: '#1e1b4b',
        primaryBorderColor: '#6366f1',
        lineColor: '#4f46e5',
        secondaryColor: '#f1f5f9',
        tertiaryColor: '#ffffff',
      },
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      suppressErrorRendering: true,
      flowchart: { useMaxWidth: true, htmlLabels: true, curve: 'basis' },
      sequence: { useMaxWidth: true, showSequenceNumbers: true },
    })
    mermaidInitialized = true
  }
}

/**
 * Escapes raw HTML entities in text.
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
 * Converts Markdown content to rich HTML while protecting code and diagram blocks.
 */
function convertMarkdownToPrintHtml(md: string): string {
  // 1. Extract and preserve code blocks
  const codeBlocks: Array<{ lang: string; code: string }> = []
  let processed = md.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const placeholder = `__CDGS_CODE_BLOCK_${codeBlocks.length}__`
    codeBlocks.push({ lang: lang || 'text', code: code.trim() })
    return placeholder
  })

  // 2. Escape general HTML
  processed = escapeHtml(processed)

  // 3. Headings
  processed = processed
    .replace(/^# (.*$)/gim, '<h1 class="section-title">$1</h1>')
    .replace(/^## (.*$)/gim, '<h2 class="section-heading">$1</h2>')
    .replace(/^### (.*$)/gim, '<h3 class="subsection-heading">$1</h3>')
    .replace(/^#### (.*$)/gim, '<h4 class="sub-subsection-heading">$1</h4>')

  // 4. Inline formatting
  processed = processed
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')

  // 5. Blockquotes
  processed = processed.replace(/^&gt;\s?(.*$)/gim, '<blockquote>$1</blockquote>')

  // 6. Tables
  processed = processed.replace(
    /((?:\|.*?\|\n)+)/g,
    (tableMatch) => {
      const rows = tableMatch.trim().split('\n')
      if (rows.length < 2) return tableMatch
      const isHeaderSep = (row: string) => /^\|(?:\s*:?-+:?\s*\|)+$/.test(row)
      let tableHtml = '<div class="table-wrapper"><table class="doc-table">\n'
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
      tableHtml += '</table></div>\n'
      return tableHtml
    },
  )

  // 7. Unordered Lists
  processed = processed.replace(/^\-\s+(.*$)/gim, '<ul><li>$1</li></ul>')
  processed = processed.replace(/<\/ul>\n<ul>/g, '\n')

  // 8. Paragraphs and line breaks
  processed = processed.replace(/\n\n/g, '<br/>')

  // 9. Restore code blocks
  codeBlocks.forEach((b, idx) => {
    const escapedCode = escapeHtml(b.code)
    const replacement = `<pre class="code-block"><code class="language-${b.lang}">${escapedCode}</code></pre>`
    processed = processed.replace(`__CDGS_CODE_BLOCK_${idx}__`, replacement)
  })

  return processed
}

/**
 * Pre-renders all Mermaid diagram code blocks inside Markdown text into vector SVGs.
 */
async function processMermaidBlocksInMarkdown(md: string): Promise<string> {
  initClientMermaid()

  // Match all ```mermaid ... ``` blocks
  const mermaidMatches: string[] = []
  const placeholderPrefix = `__CDGS_MERMAID_PRE_${Date.now()}_`

  let textWithPlaceholders = md.replace(/```mermaid\s*([\s\S]*?)```/gi, (_, code) => {
    const idx = mermaidMatches.length
    mermaidMatches.push(code.trim())
    return `${placeholderPrefix}${idx}__`
  })

  // Convert surrounding markdown
  let html = convertMarkdownToPrintHtml(textWithPlaceholders)

  // Render each Mermaid block to SVG
  for (let i = 0; i < mermaidMatches.length; i++) {
    const rawCode = mermaidMatches[i]
    const renderId = `cdgs-print-mermaid-${Date.now()}-${i}`
    let renderedSvgHtml = ''

    try {
      const { svg } = await mermaid.render(renderId, rawCode)
      renderedSvgHtml = `
        <div class="diagram-figure">
          <div class="diagram-badge">Architecture Vector Diagram</div>
          <div class="diagram-svg-wrap">${svg}</div>
        </div>
      `
    } catch (err: any) {
      const errMsg = err?.message || 'Syntax error'
      renderedSvgHtml = `
        <div class="diagram-error">
          <strong>⚠️ Diagram Rendering Error:</strong> ${escapeHtml(errMsg)}
          <pre class="code-block"><code>${escapeHtml(rawCode)}</code></pre>
        </div>
      `
    } finally {
      // Clean up temporary DOM elements that Mermaid may leave
      const tempEl = document.getElementById(renderId)
      if (tempEl?.parentNode) tempEl.parentNode.removeChild(tempEl)
      const tempD = document.getElementById(`d${renderId}`)
      if (tempD?.parentNode) tempD.parentNode.removeChild(tempD)
    }

    html = html.replace(`${placeholderPrefix}${i}__`, renderedSvgHtml)
  }

  return html
}

/**
 * Generates the full self-contained HTML document with cover page, TOC, and print stylesheet.
 */
export async function buildDocumentationHtml(options: PDFExportOptions): Promise<string> {
  const { repo, versionNumber = 1, commitSha = 'HEAD', publishedAt, docArtifacts } = options

  const docTypePriority: Record<string, number> = {
    readme: 1,
    overview: 1,
    architecture: 2,
    api: 3,
    database: 4,
    module: 5,
    component: 6,
    other: 7,
  }

  const sortedDocs = [...docArtifacts].sort((a, b) => {
    const pA = docTypePriority[a.doc_type?.toLowerCase()] || 99
    const pB = docTypePriority[b.doc_type?.toLowerCase()] || 99
    return pA - pB
  })

  // Process all document sections in parallel
  const sectionHtmls = await Promise.all(
    sortedDocs.map(async (doc, idx) => {
      const sectionBody = await processMermaidBlocksInMarkdown(doc.content || '')
      const badgeClass =
        doc.doc_type === 'architecture'
          ? 'badge-arch'
          : doc.doc_type === 'api'
          ? 'badge-api'
          : doc.doc_type === 'database'
          ? 'badge-db'
          : 'badge-default'

      return `
        <div class="page-break"></div>
        <section id="doc-section-${idx + 1}" class="doc-section">
          <div class="section-header">
            <span class="section-badge ${badgeClass}">${escapeHtml((doc.doc_type || 'DOCUMENT').toUpperCase())}</span>
            <span class="section-file">${escapeHtml(doc.file_path || '')}</span>
          </div>
          <h2 class="doc-title">${escapeHtml(doc.title || doc.file_path || `Section ${idx + 1}`)}</h2>
          <div class="section-content">
            ${sectionBody}
          </div>
        </section>
      `
    }),
  )

  const formattedDate = publishedAt
    ? new Date(publishedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })

  const fullRepoName = repo.full_name || `${repo.owner || 'user'}/${repo.name}`
  const shortSha = commitSha.slice(0, 7)

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(repo.name)} — CDGS Documentation Report</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 18mm 14mm 18mm 14mm;
    }
    @page :first {
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #1e293b;
      background: #ffffff;
      line-height: 1.65;
      font-size: 13px;
      margin: 0;
      padding: 0;
    }

    /* Screen Action Bar (hidden when printing) */
    .screen-toolbar {
      position: sticky;
      top: 0;
      z-index: 9999;
      background: #0f172a;
      color: #ffffff;
      padding: 12px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .toolbar-title {
      font-size: 14px;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .toolbar-actions {
      display: flex;
      gap: 10px;
    }
    .toolbar-btn {
      background: #4f46e5;
      color: #ffffff;
      border: none;
      border-radius: 6px;
      padding: 8px 16px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 6px;
      transition: background 0.2s;
    }
    .toolbar-btn:hover {
      background: #4338ca;
    }
    .toolbar-btn-secondary {
      background: rgba(255,255,255,0.1);
      color: #e2e8f0;
      border: 1px solid rgba(255,255,255,0.2);
    }
    .toolbar-btn-secondary:hover {
      background: rgba(255,255,255,0.2);
    }

    /* Cover Page */
    .cover-page {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
      padding: 60px 40px;
      background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 60%, #312e81 100%);
      color: #ffffff;
      break-after: page;
      page-break-after: always;
    }
    .cover-badge {
      display: inline-block;
      padding: 6px 18px;
      background: rgba(99, 102, 241, 0.25);
      border: 1px solid rgba(129, 140, 248, 0.5);
      color: #a5b4fc;
      border-radius: 30px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1.5px;
      margin-bottom: 28px;
      text-transform: uppercase;
    }
    .cover-title {
      font-size: 36px;
      font-weight: 800;
      margin: 0 0 16px 0;
      color: #f8fafc;
      letter-spacing: -0.5px;
      line-height: 1.2;
    }
    .cover-subtitle {
      font-size: 17px;
      color: #cbd5e1;
      margin: 0 0 40px 0;
      max-width: 600px;
      line-height: 1.5;
    }
    .cover-meta {
      width: 100%;
      max-width: 520px;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 12px;
      padding: 24px;
      backdrop-filter: blur(8px);
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      padding: 10px 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 12.5px;
    }
    .meta-row:last-child {
      border-bottom: none;
    }
    .meta-label {
      color: #94a3b8;
      font-weight: 500;
    }
    .meta-value {
      color: #f1f5f9;
      font-family: monospace;
      font-weight: 600;
    }

    /* Table of Contents */
    .toc-container {
      padding: 40px 20px 20px 20px;
      max-width: 800px;
      margin: 0 auto;
    }
    .toc-title {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: 0.5px;
      color: #0f172a;
      border-bottom: 2px solid #e2e8f0;
      padding-bottom: 12px;
      margin-bottom: 24px;
    }
    .toc-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .toc-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 14px;
      border-bottom: 1px solid #f1f5f9;
      font-size: 13.5px;
      transition: background 0.15s;
    }
    .toc-item:nth-child(even) {
      background: #f8fafc;
    }
    .toc-item-title {
      font-weight: 600;
      color: #1e293b;
    }
    .toc-item-badge {
      font-size: 10.5px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 4px;
      background: #e2e8f0;
      color: #475569;
      font-family: monospace;
      letter-spacing: 0.5px;
    }

    /* Content Sections */
    .doc-section {
      padding: 30px 20px 20px 20px;
      max-width: 800px;
      margin: 0 auto;
    }
    .section-header {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 12px;
    }
    .section-badge {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 4px;
      text-transform: uppercase;
      font-family: monospace;
    }
    .badge-arch { background: #ede9fe; color: #6d28d9; border: 1px solid #ddd6fe; }
    .badge-api { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
    .badge-db { background: #ffe4e6; color: #be123c; border: 1px solid #fecdd3; }
    .badge-default { background: #f1f5f9; color: #334155; border: 1px solid #e2e8f0; }

    .section-file {
      font-size: 12px;
      color: #64748b;
      font-family: monospace;
    }
    .doc-title {
      font-size: 24px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 20px 0;
      padding-bottom: 10px;
      border-bottom: 2px solid #e2e8f0;
      line-height: 1.3;
    }
    .section-content {
      color: #334155;
      font-size: 13.5px;
    }

    /* Typography */
    .section-title { font-size: 20px; font-weight: 700; color: #0f172a; margin: 24px 0 12px 0; }
    .section-heading { font-size: 17px; font-weight: 700; color: #1e293b; margin: 20px 0 10px 0; }
    .subsection-heading { font-size: 15px; font-weight: 600; color: #334155; margin: 16px 0 8px 0; }
    .sub-subsection-heading { font-size: 13.5px; font-weight: 600; color: #475569; margin: 14px 0 6px 0; }

    /* Code Blocks */
    .code-block {
      background: #0f172a;
      color: #f8fafc;
      padding: 14px 18px;
      border-radius: 8px;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11.5px;
      line-height: 1.5;
      margin: 16px 0;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .inline-code {
      background: #f1f5f9;
      color: #0f172a;
      padding: 2px 6px;
      border-radius: 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      border: 1px solid #e2e8f0;
    }

    /* Tables */
    .table-wrapper {
      margin: 16px 0;
      overflow-x: auto;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .doc-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
      border: 1px solid #cbd5e1;
    }
    .doc-table th {
      background: #f1f5f9;
      color: #1e293b;
      font-weight: 700;
      text-align: left;
      padding: 10px 14px;
      border: 1px solid #cbd5e1;
    }
    .doc-table td {
      padding: 8px 14px;
      border: 1px solid #e2e8f0;
      color: #334155;
    }
    .doc-table tr:nth-child(even) {
      background: #f8fafc;
    }

    /* Blockquotes */
    blockquote {
      margin: 16px 0;
      padding: 10px 16px;
      border-left: 4px solid #6366f1;
      background: #eef2ff;
      color: #312e81;
      font-size: 13px;
      border-radius: 0 6px 6px 0;
    }

    /* Diagrams */
    .diagram-figure {
      margin: 24px 0;
      padding: 16px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.04);
      page-break-inside: avoid;
      break-inside: avoid;
      text-align: center;
    }
    .diagram-badge {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      color: #4f46e5;
      background: #e0e7ff;
      padding: 2px 8px;
      border-radius: 4px;
      margin-bottom: 12px;
      text-transform: uppercase;
      font-family: monospace;
    }
    .diagram-svg-wrap {
      display: flex;
      justify-content: center;
      align-items: center;
      overflow-x: auto;
    }
    .diagram-svg-wrap svg {
      max-width: 100% !important;
      height: auto !important;
      display: block;
      margin: 0 auto;
    }
    .diagram-error {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
      padding: 12px 16px;
      border-radius: 8px;
      margin: 16px 0;
      font-size: 12px;
      page-break-inside: avoid;
      break-inside: avoid;
    }

    /* Print media rules */
    .page-break {
      page-break-before: always;
      break-before: page;
    }

    @media print {
      .screen-toolbar {
        display: none !important;
      }
      body {
        margin: 0;
        padding: 0;
      }
      .cover-page {
        height: 100vh !important;
        min-height: 100vh !important;
      }
    }
  </style>
</head>
<body>
  <!-- Floating Top Action Bar (Visible in browser, hidden on print) -->
  <div class="screen-toolbar">
    <div class="toolbar-title">
      <span>📄 ${escapeHtml(repo.name)} — CDGS Documentation Report (v${versionNumber})</span>
    </div>
    <div class="toolbar-actions">
      <button class="toolbar-btn" onclick="window.print()">
        🖨️ Save as PDF / Print
      </button>
      <button class="toolbar-btn toolbar-btn-secondary" onclick="window.close()">
        ✕ Close
      </button>
    </div>
  </div>

  <!-- Cover Page -->
  <div class="cover-page">
    <div class="cover-badge">CONTINUOUS DOCUMENTATION GENERATION SYSTEM</div>
    <h1 class="cover-title">${escapeHtml(repo.name)}</h1>
    <div class="cover-subtitle">Complete Software Architecture & System Documentation Report</div>

    <div class="cover-meta">
      <div class="meta-row">
        <span class="meta-label">Repository:</span>
        <span class="meta-value">${escapeHtml(fullRepoName)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Version:</span>
        <span class="meta-value">v${versionNumber}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Commit SHA:</span>
        <span class="meta-value">${escapeHtml(shortSha)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Generated Date:</span>
        <span class="meta-value">${escapeHtml(formattedDate)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Total Artifacts:</span>
        <span class="meta-value">${sortedDocs.length} Documents</span>
      </div>
    </div>
  </div>

  <!-- Table of Contents -->
  <div class="page-break"></div>
  <div class="toc-container">
    <h2 class="toc-title">TABLE OF CONTENTS</h2>
    <ul class="toc-list">
      ${sortedDocs
        .map(
          (doc, idx) => `
        <li class="toc-item">
          <span class="toc-item-title">${idx + 1}. ${escapeHtml(doc.title || doc.file_path)}</span>
          <span class="toc-item-badge">${escapeHtml((doc.doc_type || 'DOC').toUpperCase())}</span>
        </li>`,
        )
        .join('\n')}
    </ul>
  </div>

  <!-- Documentation Sections -->
  ${sectionHtmls.join('\n')}

  <script>
    // Automatically trigger browser print dialog once window and SVG layout render
    window.addEventListener('DOMContentLoaded', () => {
      setTimeout(() => {
        window.print();
      }, 500);
    });
  </script>
</body>
</html>`
}

/**
 * Triggers client-side vector PDF generation and opens the print dialog.
 */
export async function exportDocumentationPdfClientSide(options: PDFExportOptions): Promise<void> {
  const htmlContent = await buildDocumentationHtml(options)

  // 1. Try opening in a new dedicated tab / window
  const printWindow = window.open('', '_blank')

  if (printWindow) {
    printWindow.document.open()
    printWindow.document.write(htmlContent)
    printWindow.document.close()
    printWindow.focus()
    return
  }

  // 2. Fallback: If popup blocker blocked window.open, use a hidden iframe
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow?.document
  if (doc) {
    doc.open()
    doc.write(htmlContent)
    doc.close()
    setTimeout(() => {
      iframe.contentWindow?.focus()
      iframe.contentWindow?.print()
      setTimeout(() => {
        iframe.remove()
      }, 2000)
    }, 600)
  }
}
