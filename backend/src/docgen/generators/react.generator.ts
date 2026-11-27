import type { UniversalCodeModel } from '../ucm.types'
import type { GeneratedDocument } from '../docgen.types'
import { computeContentHash } from '../parser.service'

/**
 * Specialized generator for React Components & Frontend UI Reference (docs/react-components.md).
 */
export function generateReactComponentsDoc(ucm: UniversalCodeModel): GeneratedDocument | null {
  const reactEntities = ucm.entities.filter(
    (e) => e.kind === 'component' || e.kind === 'hook' || (e.filePath && (e.filePath.endsWith('.jsx') || e.filePath.endsWith('.tsx')))
  )

  if (reactEntities.length === 0) {
    return null
  }

  const lines: string[] = [
    `# ${ucm.metadata.repoName} — React Component & UI Reference`,
    '',
    `**Detected Frontend Frameworks**: ${ucm.metadata.frameworks.join(', ') || 'React'}`,
    `**Total React Components / Hooks**: ${reactEntities.length}`,
    '',
    '---',
    '',
  ]

  for (const entity of reactEntities) {
    lines.push(
      `## ⚛️ \`${entity.name}\``,
      '',
      `- **Type**: \`${entity.kind}\``,
      `- **Source Location**: [\`${entity.filePath}\`](file:///${entity.filePath}) (Lines ${entity.startLine}–${entity.endLine})`,
      `- **Language**: \`${entity.language}\``,
      '',
      `### Responsibilities`,
      entity.description || `React ${entity.kind} \`${entity.name}\` rendered in \`${entity.filePath}\`.`,
      '',
    )

    if (entity.parameters && entity.parameters.length > 0) {
      lines.push('### Props / Parameters')
      lines.push('| Name | Type | Description |')
      lines.push('| :--- | :--- | :--- |')
      for (const p of entity.parameters) {
        lines.push(`| \`${p.name}\` | \`${p.type || 'any'}\` | ${p.description || 'Component prop/parameter'} |`)
      }
      lines.push('')
    }

    if (entity.dependencies && entity.dependencies.length > 0) {
      lines.push('### Dependencies & Hooks')
      lines.push(entity.dependencies.map((d) => `- \`${d}\``).join('\n'))
      lines.push('')
    }

    lines.push('---', '')
  }

  const content = lines.join('\n')

  return {
    filePath: 'docs/react-components.md',
    docType: 'other',
    title: 'React Component & UI Reference',
    content,
    contentHash: computeContentHash(content),
  }
}
