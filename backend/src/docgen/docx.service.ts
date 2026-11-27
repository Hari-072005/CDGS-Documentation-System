import {
  Document as DocxDocument,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
} from 'docx'
import { logger } from '../logger'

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
 * Parses markdown content into a list of docx Paragraphs, Tables, and formatted code blocks.
 * Generates purely in Node.js memory with zero headless browser overhead.
 */
async function parseMarkdownToDocxElements(content: string): Promise<(Paragraph | Table)[]> {
  const elements: (Paragraph | Table)[] = []
  const lines = content.split('\n')

  let inMermaidBlock = false
  let mermaidAccumulator: string[] = []
  let inCodeBlock = false
  let codeAccumulator: string[] = []
  let tableAccumulator: string[] = []

  function flushMermaid() {
    if (mermaidAccumulator.length === 0) return
    const code = mermaidAccumulator.join('\n').trim()
    mermaidAccumulator = []
    inMermaidBlock = false

    elements.push(
      new Paragraph({
        children: [
          new TextRun({
            text: '📊 Mermaid Diagram Specification',
            bold: true,
            size: 18,
            color: '4F46E5',
          }),
        ],
        spacing: { before: 150, after: 60 },
      }),
    )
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
        spacing: { before: 60, after: 150 },
      }),
    )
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
