import puppeteer, { type Browser } from 'puppeteer'
import fs from 'fs'
import path from 'path'
import {
  Document as DocxDocument,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  ImageRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
} from 'docx'
import { logger } from '../logger'
import { getPuppeteerLaunchArgs } from './puppeteerHelper'

export interface DocxDocItem {
  title: string
  docType: string
  filePath: string
  content: string
}

export interface DocxExportOptions {
  repoFullName: string
  commitSha: string
  versionNumber: number
  publishedAt: string
  documents: DocxDocItem[]
}

/**
 * Renders a Mermaid diagram into a high-resolution PNG image Buffer using Puppeteer.
 */
export async function renderMermaidToPngBuffer(mermaidCode: string): Promise<Buffer | null> {
  let browser: Browser | null = null
  try {
    const launchArgs = await getPuppeteerLaunchArgs()
    browser = await puppeteer.launch(launchArgs)

    const page = await browser.newPage()
    await page.setViewport({ width: 1400, height: 900, deviceScaleFactor: 2 })

    const possiblePaths = [
      path.resolve(__dirname, '../assets/mermaid.min.js'),
      path.resolve(__dirname, '../../src/assets/mermaid.min.js'),
      path.resolve(process.cwd(), 'src/assets/mermaid.min.js'),
      path.resolve(process.cwd(), 'backend/src/assets/mermaid.min.js'),
      path.resolve(process.cwd(), 'node_modules/mermaid/dist/mermaid.min.js'),
      path.resolve(process.cwd(), 'backend/node_modules/mermaid/dist/mermaid.min.js'),
      path.resolve(__dirname, '../../node_modules/mermaid/dist/mermaid.min.js'),
      path.resolve(__dirname, '../../../node_modules/mermaid/dist/mermaid.min.js'),
      path.resolve(process.cwd(), 'frontend/node_modules/mermaid/dist/mermaid.min.js'),
      path.resolve(process.cwd(), '../frontend/node_modules/mermaid/dist/mermaid.min.js'),
    ]
    const localMermaidPath = possiblePaths.find((p) => fs.existsSync(p))

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body {
      margin: 0;
      padding: 30px;
      background: #ffffff;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .mermaid-container {
      display: inline-block;
      padding: 20px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
    }
  </style>
</head>
<body>
  <div class="mermaid-container">
    <div class="mermaid"></div>
  </div>
</body>
</html>`

    await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 15000 })

    if (localMermaidPath) {
      await page.addScriptTag({ path: localMermaidPath })
    } else {
      await page.addScriptTag({ url: 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js' })
    }

    const rendered = await page.evaluate(async (diagramCode: string) => {
      const win = window as any
      if (!win.mermaid) return false
      win.mermaid.initialize({
        startOnLoad: false,
        theme: 'default',
        securityLevel: 'loose',
      })
      const container = document.querySelector('.mermaid')
      if (!container) return false
      try {
        const id = `docx-mermaid-${Date.now()}`
        const { svg } = await win.mermaid.render(id, diagramCode.trim())
        container.innerHTML = svg
        return true
      } catch {
        return false
      }
    }, mermaidCode)

    if (!rendered) {
      return null
    }

    const el = await page.$('.mermaid-container')
    if (!el) return null

    const screenshotBuffer = await el.screenshot({ type: 'png' })
    return Buffer.from(screenshotBuffer)
  } catch (err: any) {
    logger.warn({ err: err?.message }, 'Failed to render Mermaid diagram to PNG buffer with Puppeteer')
    return null
  } finally {
    if (browser) {
      await browser.close().catch(() => null)
    }
  }
}

/**
 * Parses markdown content into a list of docx Paragraphs, Tables, and embedded Diagram images.
 */
async function parseMarkdownToDocxElements(content: string): Promise<(Paragraph | Table)[]> {
  const elements: (Paragraph | Table)[] = []
  const lines = content.split('\n')

  let inMermaidBlock = false
  let mermaidAccumulator: string[] = []
  let inCodeBlock = false
  let codeAccumulator: string[] = []
  let tableAccumulator: string[] = []

  async function flushMermaid() {
    if (mermaidAccumulator.length === 0) return
    const code = mermaidAccumulator.join('\n').trim()
    mermaidAccumulator = []
    inMermaidBlock = false

    const pngBuffer = await renderMermaidToPngBuffer(code)
    if (pngBuffer) {
      elements.push(
        new Paragraph({
          children: [
            new ImageRun({
              data: pngBuffer,
              transformation: {
                width: 550,
                height: 320,
              },
              type: 'png',
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { before: 200, after: 100 },
        }),
      )
      elements.push(
        new Paragraph({
          children: [
            new TextRun({
              text: 'Figure: Verified System Diagram (rendered from repository source)',
              italics: true,
              size: 18,
              color: '64748B',
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 200 },
        }),
      )
    } else {
      // Fallback: render formatted code block if image render failed
      elements.push(
        new Paragraph({
          children: [
            new TextRun({
              text: code,
              font: 'Consolas',
              size: 16,
              color: '334155',
            }),
          ],
          spacing: { before: 100, after: 100 },
        }),
      )
    }
  }

  function flushCode() {
    if (codeAccumulator.length === 0) return
    const text = codeAccumulator.join('\n')
    codeAccumulator = []
    inCodeBlock = false
    elements.push(
      new Paragraph({
        children: [
          new TextRun({
            text,
            font: 'Consolas',
            size: 18,
            color: '1E293B',
          }),
        ],
        spacing: { before: 120, after: 120 },
      }),
    )
  }

  function flushTable() {
    if (tableAccumulator.length < 2) {
      tableAccumulator = []
      return
    }
    const rows = tableAccumulator
      .filter((r) => !/^\|(?:\s*:?-+:?\s*\|)+$/.test(r.trim()))
      .map((row) => {
        const cells = row.split('|').slice(1, -1).map((c) => c.trim())
        return new TableRow({
          children: cells.map(
            (cellText) =>
              new TableCell({
                children: [new Paragraph({ text: cellText })],
                width: { size: 100 / Math.max(cells.length, 1), type: WidthType.PERCENTAGE },
              }),
          ),
        })
      })
    tableAccumulator = []
    if (rows.length > 0) {
      elements.push(
        new Table({
          rows,
          width: { size: 100, type: WidthType.PERCENTAGE },
        }),
      )
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    if (line.trim().startsWith('```mermaid')) {
      if (tableAccumulator.length > 0) flushTable()
      inMermaidBlock = true
      mermaidAccumulator = []
      continue
    }

    if (inMermaidBlock) {
      if (line.trim() === '```') {
        await flushMermaid()
      } else {
        mermaidAccumulator.push(line)
      }
      continue
    }

    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        flushCode()
      } else {
        if (tableAccumulator.length > 0) flushTable()
        inCodeBlock = true
        codeAccumulator = []
      }
      continue
    }

    if (inCodeBlock) {
      codeAccumulator.push(line)
      continue
    }

    if (line.trim().startsWith('|')) {
      tableAccumulator.push(line)
      continue
    } else if (tableAccumulator.length > 0) {
      flushTable()
    }

    // Markdown Headings
    if (line.startsWith('# ')) {
      elements.push(
        new Paragraph({
          text: line.replace('# ', '').trim(),
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 300, after: 150 },
        }),
      )
    } else if (line.startsWith('## ')) {
      elements.push(
        new Paragraph({
          text: line.replace('## ', '').trim(),
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 120 },
        }),
      )
    } else if (line.startsWith('### ')) {
      elements.push(
        new Paragraph({
          text: line.replace('### ', '').trim(),
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 200, after: 100 },
        }),
      )
    } else if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      elements.push(
        new Paragraph({
          text: line.replace(/^[\s\-*]+/, '').trim(),
          bullet: { level: 0 },
          spacing: { after: 60 },
        }),
      )
    } else if (line.trim()) {
      elements.push(
        new Paragraph({
          children: [
            new TextRun({
              text: line.trim(),
              size: 22,
              color: '1E293B',
            }),
          ],
          spacing: { after: 120 },
        }),
      )
    }
  }

  if (tableAccumulator.length > 0) flushTable()
  if (inMermaidBlock) await flushMermaid()
  if (inCodeBlock) flushCode()

  return elements
}

/**
 * Generates high-quality Microsoft Word (.docx) documentation report buffer.
 */
export async function generateDocumentationDocx(opts: DocxExportOptions): Promise<Buffer> {
  const { repoFullName, commitSha, versionNumber, publishedAt, documents } = opts

  logger.info({ repoFullName, versionNumber, count: documents.length }, 'Generating Word (.docx) documentation report')

  const docSections: (Paragraph | Table)[] = [
    // Document Title Banner
    new Paragraph({
      children: [
        new TextRun({
          text: 'CDGS AUTOMATED DOCUMENTATION REPORT',
          bold: true,
          size: 20,
          color: '4F46E5',
        }),
      ],
      spacing: { after: 100 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: repoFullName,
          bold: true,
          size: 48,
          color: '0F172A',
        }),
      ],
      spacing: { after: 150 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Version v${versionNumber} | Commit SHA: ${commitSha.slice(0, 7)} | Date: ${new Date(publishedAt).toLocaleDateString()}`,
          size: 20,
          color: '64748B',
        }),
      ],
      spacing: { after: 400 },
    }),
  ]

  // Add individual documentation artifacts
  for (const doc of documents) {
    docSections.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `Section: ${doc.title || doc.filePath} [${doc.docType.toUpperCase()}]`,
            bold: true,
            size: 28,
            color: '1E293B',
          }),
        ],
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 400, after: 150 },
      }),
    )

    const parsedElements = await parseMarkdownToDocxElements(doc.content)
    docSections.push(...parsedElements)
  }

  const docxFile = new DocxDocument({
    sections: [
      {
        properties: {},
        children: docSections,
      },
    ],
  })

  const buffer = await Packer.toBuffer(docxFile)
  logger.info({ repoFullName, sizeBytes: buffer.length }, 'Word (.docx) report generated successfully')
  return Buffer.from(buffer)
}
