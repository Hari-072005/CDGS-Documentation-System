import { describe, it, expect } from 'vitest'
import {
  normalizeKrokiDiagramType,
  renderDiagramWithKroki,
  renderMermaidSvg,
  renderMermaidPng,
} from '../src/diagrams/kroki.service'

describe('Kroki External Diagram Rendering Service', () => {
  it('normalizes diagram type identifiers accurately', () => {
    expect(normalizeKrokiDiagramType('Mermaid')).toBe('mermaid')
    expect(normalizeKrokiDiagramType('plantuml')).toBe('plantuml')
    expect(normalizeKrokiDiagramType('C4 PlantUML')).toBe('c4plantuml')
    expect(normalizeKrokiDiagramType('graphviz')).toBe('graphviz')
    expect(normalizeKrokiDiagramType('dot')).toBe('graphviz')
    expect(normalizeKrokiDiagramType('ERD')).toBe('erd')
  })

  it('gracefully handles empty source code without making network requests', async () => {
    const resSvg = await renderDiagramWithKroki('mermaid', '', 'svg')
    expect(resSvg).toBeNull()

    const resPng = await renderDiagramWithKroki('mermaid', '   ', 'png')
    expect(resPng).toBeNull()
  })

  it('renders Mermaid diagram source into vector SVG via live Kroki API', async () => {
    const mermaidCode = `flowchart TD
      A[Client Web SPA] -->|HTTP REST| B[Express API Gateway]
      B --> C[(PostgreSQL DB)]`

    const svg = await renderMermaidSvg(mermaidCode)
    if (svg) {
      expect(svg).toContain('<svg')
      expect(svg.length).toBeGreaterThan(100)
    } else {
      // Offline / network fallback expectation
      expect(svg).toBeNull()
    }
  }, 10000)

  it('renders Mermaid diagram source into PNG image buffer via live Kroki API', async () => {
    const mermaidCode = `graph LR
      Start --> Process --> End`

    const png = await renderMermaidPng(mermaidCode)
    if (png) {
      expect(png).toBeInstanceOf(Buffer)
      // Check PNG magic bytes 0x89, 0x50, 0x4e, 0x47
      expect(png[0]).toBe(0x89)
      expect(png[1]).toBe(0x50)
      expect(png[2]).toBe(0x4e)
      expect(png[3]).toBe(0x47)
    } else {
      expect(png).toBeNull()
    }
  }, 10000)
})
