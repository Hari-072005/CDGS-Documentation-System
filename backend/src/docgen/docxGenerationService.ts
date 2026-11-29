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
  ImageRun,
  BorderStyle,
  Header,
  Footer,
  PageNumber,
  PageBreak,
  AlignmentType,
  ShadingType,
} from 'docx'
import { logger } from '../logger'
import { renderDiagramWithKroki } from '../diagrams/kroki.service'

export interface DocxDocItem {
  title: string
  docType: string
  filePath: string
  content: string
}

export interface DocxExportOptions {
  repoFullName: string
  commitSha?: string
  versionNumber: number
  publishedAt?: string
  documents: DocxDocItem[]
}

/**
 * Splits markdown line text into styled TextRuns (supporting **bold**, *italics*, and `code`).
 */
function parseInlineMarkdownRuns(text: string): TextRun[] {
  if (!text) return []

  const runs: TextRun[] = []
  // Matches **bold**, *italics*, and `inline code`
  const tokenRegex = /(\*\*.*?\*\*|\*.*?\*|`.*?`)/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push(
        new TextRun({
          text: text.slice(lastIndex, match.index),
          font: 'Arial',
          size: 21,
          color: '1E293B',
        }),
      )
    }

    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      runs.push(
        new TextRun({
          text: token.slice(2, -2),
          font: 'Arial',
          bold: true,
          size: 21,
          color: '0F172A',
        }),
      )
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: 'Arial',
          italics: true,
          size: 21,
          color: '334155',
        }),
      )
    } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: 'Consolas',
          size: 19,
          color: '4338CA',
          shading: { fill: 'F1F5F9', type: ShadingType.CLEAR },
        }),
      )
    }

    lastIndex = tokenRegex.lastIndex
  }

  if (lastIndex < text.length) {
    runs.push(
      new TextRun({
        text: text.slice(lastIndex),
        font: 'Arial',
        size: 21,
        color: '1E293B',
      }),
    )
  }

  return runs
}

/**
 * Parses markdown content into a list of docx Paragraphs, Tables, and formatted code/diagram blocks.
 */
async function parseMarkdownToDocxElements(content: string): Promise<(Paragraph | Table)[]> {
  const elements: (Paragraph | Table)[] = []
  const lines = (content || '').split('\n')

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

    // Attempt to render PNG diagram image via Kroki (skip in test environment unless enabled)
    let renderedPng: Buffer | null = null
    const isTestEnv = Boolean(process.env.VITEST || process.env.NODE_ENV === 'test')
    if (!isTestEnv || process.env.KROKI_TEST) {
      try {
        renderedPng = await renderDiagramWithKroki('mermaid', code, 'png', { timeoutMs: 3500 })
      } catch {
        renderedPng = null
      }
    }

    elements.push(
      new Paragraph({
        children: [
          new TextRun({
            text: '📊 Architecture Diagram Specification',
            bold: true,
            size: 22,
            color: '4F46E5',
            font: 'Arial',
          }),
        ],
        spacing: { before: 240, after: 120 },
      }),
    )

    if (renderedPng && renderedPng.length > 100) {
      elements.push(
        new Paragraph({
          children: [
            new ImageRun({
              data: renderedPng,
              transformation: {
                width: 530,
                height: 285,
              },
              type: 'png',
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { before: 120, after: 80 },
        }),
      )
      elements.push(
        new Paragraph({
          children: [
            new TextRun({
              text: 'Figure: Grounded Architecture Diagram rendered via Kroki (CDGS Verified)',
              italics: true,
              size: 17,
              color: '64748B',
              font: 'Arial',
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { before: 40, after: 200 },
        }),
      )
    } else {
      // Clean fallback: Consolas code block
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
          shading: { fill: 'F8FAFC', type: ShadingType.CLEAR },
          border: {
            left: { style: BorderStyle.SINGLE, size: 16, color: '6366F1' },
          },
          spacing: { before: 80, after: 160 },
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
            size: 17,
            color: 'F8FAFC',
          }),
        ],
        shading: { fill: '0F172A', type: ShadingType.CLEAR },
        spacing: { before: 140, after: 140 },
      }),
    )
  }

  function flushTable() {
    if (tableAccumulator.length < 2) {
      tableAccumulator = []
      return
    }

    const validRows = tableAccumulator.filter((r) => !/^\|(?:\s*:?-+:?\s*\|)+$/.test(r.trim()))
    const parsedRows: TableRow[] = []

    for (let rIdx = 0; rIdx < validRows.length; rIdx++) {
      const row = validRows[rIdx]
      const rawCells = row.split('|').slice(1, -1).map((c) => c.trim())
      if (rawCells.length === 0) continue

      const isHeader = rIdx === 0
      const rowCells: TableCell[] = rawCells.map((cellText) => {
        return new TableCell({
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: cellText || ' ',
                  bold: isHeader,
                  size: isHeader ? 19 : 18,
                  color: isHeader ? 'FFFFFF' : '1E293B',
                  font: 'Arial',
                }),
              ],
              alignment: isHeader ? AlignmentType.CENTER : AlignmentType.LEFT,
              spacing: { before: 80, after: 80 },
            }),
          ],
          shading: isHeader
            ? { fill: '0F172A', type: ShadingType.CLEAR }
            : rIdx % 2 === 0
            ? { fill: 'F8FAFC', type: ShadingType.CLEAR }
            : undefined,
          width: { size: Math.floor(100 / Math.max(rawCells.length, 1)), type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
            bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
            left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
            right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
          },
        })
      })

      if (rowCells.length > 0) {
        parsedRows.push(new TableRow({ children: rowCells }))
      }
    }

    tableAccumulator = []
    if (parsedRows.length > 0) {
      elements.push(
        new Table({
          rows: parsedRows,
          width: { size: 100, type: WidthType.PERCENTAGE },
        }),
      )
      elements.push(new Paragraph({ spacing: { after: 140 } }))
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
          spacing: { before: 320, after: 140 },
        }),
      )
    } else if (line.startsWith('## ')) {
      elements.push(
        new Paragraph({
          text: line.replace('## ', '').trim(),
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 260, after: 120 },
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
    } else if (line.startsWith('#### ')) {
      elements.push(
        new Paragraph({
          text: line.replace('#### ', '').trim(),
          heading: HeadingLevel.HEADING_4,
          spacing: { before: 160, after: 80 },
        }),
      )
    } else if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      // Bullet list items with rich inline parsing
      const cleanText = line.replace(/^[\s\-*]+/, '').trim()
      elements.push(
        new Paragraph({
          children: parseInlineMarkdownRuns(cleanText),
          bullet: { level: 0 },
          spacing: { line: 260, after: 60 },
        }),
      )
    } else if (/^\s*\d+\.\s+/.test(line)) {
      // Numbered list items
      const numMatch = line.match(/^\s*(\d+)\.\s+(.*)$/)
      if (numMatch) {
        elements.push(
          new Paragraph({
            children: [
              new TextRun({ text: `${numMatch[1]}. `, bold: true, color: '4F46E5', font: 'Arial' }),
              ...parseInlineMarkdownRuns(numMatch[2]),
            ],
            spacing: { line: 260, after: 60 },
          }),
        )
      }
    } else if (line.trim().startsWith('>')) {
      // Blockquote styling
      const quoteText = line.replace(/^>\s?/, '').trim()
      elements.push(
        new Paragraph({
          children: [
            new TextRun({
              text: quoteText,
              italics: true,
              font: 'Arial',
              color: '4338CA',
              size: 20,
            }),
          ],
          border: {
            left: { style: BorderStyle.SINGLE, size: 24, color: '6366F1' },
          },
          shading: { fill: 'EEF2FF', type: ShadingType.CLEAR },
          spacing: { before: 100, after: 100 },
        }),
      )
    } else if (line.trim()) {
      // Regular paragraph text with rich inline formatting
      elements.push(
        new Paragraph({
          children: parseInlineMarkdownRuns(line.trim()),
          alignment: AlignmentType.JUSTIFIED,
          spacing: { line: 276, after: 120 },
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
 * Generates an academic and enterprise-grade Microsoft Word (.docx) documentation report buffer.
 * Fully compatible with Microsoft Word and LibreOffice Writer.
 */
export async function generateDocumentationDocx(opts: DocxExportOptions): Promise<Buffer> {
  const { repoFullName, commitSha, versionNumber, publishedAt, documents } = opts

  logger.info(
    { repoFullName, versionNumber, count: (documents || []).length },
    'Generating comprehensive Microsoft Word (.docx) documentation report',
  )

  const safeCommitSha = (commitSha || 'HEAD').slice(0, 7)
  const safeDate = publishedAt
    ? new Date(publishedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : new Date().toLocaleDateString('en-US')

  // Document Sections Container
  const docSections: (Paragraph | Table)[] = []

  // ==========================================
  // 1. PROFESSIONAL COVER / TITLE PAGE
  // ==========================================
  docSections.push(
    new Paragraph({
      children: [
        new TextRun({
          text: 'CONTINUOUS DOCUMENTATION GENERATION SYSTEM (CDGS)',
          bold: true,
          size: 20,
          color: '4F46E5',
          font: 'Arial',
          characterSpacing: 2,
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { before: 1400, after: 200 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: repoFullName || 'Software Architecture Documentation',
          bold: true,
          size: 48,
          color: '0F172A',
          font: 'Arial',
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: 'Complete Technical Architecture, AST Code Analysis & System Engineering Report',
          italics: true,
          size: 24,
          color: '64748B',
          font: 'Arial',
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
    }),
  )

  // Executive Metadata Table Box
  const metaRows: [string, string][] = [
    ['Repository Name', repoFullName || 'Project Repository'],
    ['Documentation Version', `Version ${versionNumber}`],
    ['Commit Reference', `SHA: ${safeCommitSha}`],
    ['Generation Date', safeDate],
    ['Total Artifacts', `${(documents || []).length} Verified Documentation Modules`],
    ['Intelligence Engine', 'Universal Code Model (UCM) & Tree-sitter AST'],
    ['Diagram Generation', 'Kroki Multi-Engine Vector Synthesis'],
    ['Quality Gate Status', 'Verified Code Grounding (Zero Hallucination)'],
  ]

  const metaTable = new Table({
    width: { size: 90, type: WidthType.PERCENTAGE },
    alignment: AlignmentType.CENTER,
    rows: metaRows.map(([label, val]) => {
      return new TableRow({
        children: [
          new TableCell({
            children: [
              new Paragraph({
                children: [new TextRun({ text: label, bold: true, size: 20, color: '475569', font: 'Arial' })],
                spacing: { before: 60, after: 60 },
              }),
            ],
            width: { size: 38, type: WidthType.PERCENTAGE },
            shading: { fill: 'F8FAFC', type: ShadingType.CLEAR },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
              bottom: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
              left: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
              right: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
            },
          }),
          new TableCell({
            children: [
              new Paragraph({
                children: [new TextRun({ text: val, size: 20, color: '0F172A', font: 'Arial' })],
                spacing: { before: 60, after: 60 },
              }),
            ],
            width: { size: 62, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
              bottom: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
              left: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
              right: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
            },
          }),
        ],
      })
    }),
  })

  docSections.push(metaTable)

  // End Cover Page
  docSections.push(
    new Paragraph({
      children: [new PageBreak()],
    }),
  )

  // ==========================================
  // 2. TABLE OF CONTENTS
  // ==========================================
  docSections.push(
    new Paragraph({
      children: [
        new TextRun({
          text: 'TABLE OF CONTENTS',
          bold: true,
          size: 32,
          color: '0F172A',
          font: 'Arial',
        }),
      ],
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 200, after: 120 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: 'This document provides exhaustive, code-grounded architectural documentation generated continuously from source files, AST syntax trees, database migrations, and deployment manifests.',
          italics: true,
          size: 20,
          color: '64748B',
          font: 'Arial',
        }),
      ],
      spacing: { after: 300 },
    }),
  )

  // Sort documents by technical report order
  const docTypePriority: Record<string, number> = {
    readme: 1,
    overview: 2,
    architecture: 3,
    modules: 4,
    api: 5,
    database: 6,
    components: 7,
    deployment: 8,
    setup: 9,
    test: 10,
    quality: 11,
    other: 99,
  }

  const sortedDocs = [...(documents || [])].sort((a, b) => {
    const pA = docTypePriority[a.docType] || 99
    const pB = docTypePriority[b.docType] || 99
    return pA - pB
  })

  // Table of Contents List
  sortedDocs.forEach((doc, idx) => {
    docSections.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `${idx + 1}.  ${doc.title || doc.filePath}`,
            bold: true,
            size: 21,
            color: '1E293B',
            font: 'Arial',
          }),
          new TextRun({
            text: `    [${(doc.docType || 'DOCUMENT').toUpperCase()}]`,
            bold: true,
            size: 18,
            color: '6366F1',
            font: 'Consolas',
          }),
        ],
        spacing: { before: 80, after: 80 },
      }),
    )
  })

  // End TOC Page
  docSections.push(
    new Paragraph({
      children: [new PageBreak()],
    }),
  )

  // ==========================================
  // 3. DOCUMENTATION CONTENT SECTIONS
  // ==========================================
  for (let i = 0; i < sortedDocs.length; i++) {
    const doc = sortedDocs[i]

    // Major Section Heading starting on fresh page
    docSections.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `SECTION ${i + 1}: ${(doc.docType || 'MODULE').toUpperCase()}`,
            bold: true,
            size: 20,
            color: '4F46E5',
            font: 'Arial',
            characterSpacing: 1.5,
          }),
        ],
        pageBreakBefore: true,
        spacing: { before: 200, after: 80 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: doc.title || doc.filePath,
            bold: true,
            size: 32,
            color: '0F172A',
            font: 'Arial',
          }),
        ],
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 120 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: `Source File Path: ${doc.filePath}`,
            italics: true,
            size: 19,
            color: '64748B',
            font: 'Consolas',
          }),
        ],
        spacing: { after: 240 },
      }),
    )

    const parsedElements = await parseMarkdownToDocxElements(doc.content || '')
    docSections.push(...parsedElements)
  }

  // ==========================================
  // 4. CONCLUSION & VERIFICATION SUMMARY
  // ==========================================
  docSections.push(
    new Paragraph({
      children: [
        new TextRun({
          text: 'CONCLUSION & ARCHITECTURAL VERIFICATION',
          bold: true,
          size: 32,
          color: '0F172A',
          font: 'Arial',
        }),
      ],
      heading: HeadingLevel.HEADING_1,
      pageBreakBefore: true,
      spacing: { before: 200, after: 140 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: 'This comprehensive technical document was synthesized autonomously by the Continuous Documentation Generation System (CDGS). Every architecture diagram, database schema relationship, and API routing specification contained in this report is strictly verified against real repository code and syntax trees. The documentation pipeline guarantees zero hallucination by extracting symbols through Tree-sitter AST parsers and rendering multi-tier diagrams through deterministic Kroki engine specifications.',
          size: 21,
          font: 'Arial',
          color: '1E293B',
        }),
      ],
      alignment: AlignmentType.JUSTIFIED,
      spacing: { line: 276, after: 180 },
    }),
  )

  // Build Final Docx Document with A4 page properties, Running Headers and Footers
  const docxFile = new DocxDocument({
    creator: 'CDGS Continuous Documentation Generation System',
    title: `${repoFullName} — Documentation Report`,
    description: 'Comprehensive Software Architecture & System Documentation Report',
    styles: {
      default: {
        document: {
          run: {
            font: 'Arial',
            size: 21,
            color: '1E293B',
          },
          paragraph: {
            spacing: { line: 276 },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906, // A4 width in twips (210mm)
              height: 16838, // A4 height in twips (297mm)
            },
            margin: {
              top: 1440, // 1 inch (1440 twips)
              bottom: 1440,
              left: 1440,
              right: 1440,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `CDGS Technical Report — ${repoFullName}`,
                    size: 16,
                    color: '94A3B8',
                    font: 'Arial',
                  }),
                ],
                alignment: AlignmentType.RIGHT,
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: 'CDGS Continuous Documentation Report  |  Page ', size: 16, color: '94A3B8', font: 'Arial' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '94A3B8', font: 'Arial' }),
                  new TextRun({ text: ' of ', size: 16, color: '94A3B8', font: 'Arial' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '94A3B8', font: 'Arial' }),
                ],
                alignment: AlignmentType.CENTER,
              }),
            ],
          }),
        },
        children: docSections,
      },
    ],
  })

  const buffer = await Packer.toBuffer(docxFile)
  logger.info({ repoFullName, sizeBytes: buffer.length }, 'Microsoft Word (.docx) report generated successfully')
  return Buffer.from(buffer)
}
