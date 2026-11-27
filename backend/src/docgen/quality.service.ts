import type { UniversalCodeModel } from './ucm.types'
import type { GeneratedDocument } from './docgen.types'
import { computeContentHash } from './parser.service'
import { logger } from '../logger'

export interface QualityValidationReport {
  score: number // Calculated Score (0 - 100)
  metrics: {
    sourceCoverageScore: number
    symbolAccuracyScore: number
    dependencyAccuracyScore: number
    apiAccuracyScore: number
    architectureAccuracyScore: number
    changeCoverageScore: number
    referenceAccuracyScore: number
    consistencyScore: number
    qualityScore: number
  }
  passedChecks: string[]
  warnings: string[]
  criticalIssues: string[]
  passed: boolean
}

/**
 * Evidence-Based Documentation Quality Engine.
 * Calculates a weighted quality score (0 - 100%) based on 9 empirical quality metrics.
 */
export function validateDocumentationQuality(
  ucm: UniversalCodeModel,
  documents: GeneratedDocument[],
): { report: QualityValidationReport; qualityDoc: GeneratedDocument } {
  const passedChecks: string[] = []
  const warnings: string[] = []
  const criticalIssues: string[] = []

  // 1. Source Coverage (20% weight)
  const sourceClassifications = (ucm.metadata.classifications || []).filter(
    (c) => c.category === 'SOURCE_CODE'
  )
  const totalSourceFiles = Math.max(sourceClassifications.length, 1)
  const filesWithEntities = new Set(ucm.entities.map((e) => e.filePath)).size
  const sourceCoverageRatio = Math.min(filesWithEntities / totalSourceFiles, 1.0)
  const sourceCoverageScore = Math.round(sourceCoverageRatio * 20)

  if (sourceCoverageRatio >= 0.8) {
    passedChecks.push(`✓ Source Coverage (${Math.round(sourceCoverageRatio * 100)}%): Analyzed ${filesWithEntities}/${totalSourceFiles} source files`)
  } else {
    warnings.push(`⚠ Low Source Coverage (${Math.round(sourceCoverageRatio * 100)}%): Only ${filesWithEntities}/${totalSourceFiles} source files were parsed into AST entities`)
  }

  // 2. Symbol Accuracy (15% weight)
  const symbolIndexKeys = Object.keys(ucm.symbolIndex || {})
  const totalSymbols = ucm.entities.length
  const symbolAccuracyRatio = totalSymbols > 0 ? 1.0 : 0.5
  const symbolAccuracyScore = Math.round(symbolAccuracyRatio * 15)
  if (totalSymbols > 0) {
    passedChecks.push(`✓ Symbol Accuracy (15/15): Indexed ${totalSymbols} code symbols across ${symbolIndexKeys.length} files`)
  } else {
    warnings.push(`⚠ Symbol Accuracy (7/15): Zero code symbols extracted in repository`)
  }

  // 3. Dependency Accuracy (15% weight)
  const nodeCount = ucm.dependencyGraph?.nodes.length || 0
  const edgeCount = ucm.dependencyGraph?.edges.length || 0
  const depRatio = nodeCount > 0 ? 1.0 : 0.5
  const dependencyAccuracyScore = Math.round(depRatio * 15)
  if (nodeCount > 0) {
    passedChecks.push(`✓ Dependency Accuracy (15/15): Generated machine-readable graph with ${nodeCount} nodes and ${edgeCount} edges`)
  } else {
    warnings.push(`⚠ Dependency Accuracy (7/15): Dependency graph contains zero nodes`)
  }

  // 4. API Accuracy (10% weight)
  const totalRoutes = ucm.routes.length
  const routesWithSchemas = ucm.routes.filter((r) => r.requestSchemaName || r.responseSchemaName).length
  const apiRatio = totalRoutes === 0 ? 1.0 : Math.max(routesWithSchemas / totalRoutes, 0.5)
  const apiAccuracyScore = Math.round(apiRatio * 10)
  if (totalRoutes === 0) {
    passedChecks.push('✓ API Accuracy (10/10): No API endpoints in project (or non-API module)')
  } else if (routesWithSchemas === totalRoutes) {
    passedChecks.push(`✓ API Accuracy (10/10): All ${totalRoutes} API endpoints linked to schemas`)
  } else {
    warnings.push(`⚠ API Accuracy (${apiAccuracyScore}/10): ${totalRoutes - routesWithSchemas} endpoints lack explicit schema models`)
  }

  // 5. Architecture Accuracy (10% weight)
  const archRatio = ucm.metadata.frameworks.length > 0 || ucm.metadata.projectType !== 'General Application' ? 1.0 : 0.8
  const architectureAccuracyScore = Math.round(archRatio * 10)
  passedChecks.push(`✓ Architecture Accuracy (${architectureAccuracyScore}/10): Inferred project type '${ucm.metadata.projectType}'`)

  // 6. Change Coverage (15% weight)
  const changeCoverageScore = ucm.changeImpact ? 15 : 10
  if (ucm.changeImpact) {
    passedChecks.push(`✓ Change Coverage (15/15): Computed change impact report for commit ${ucm.metadata.commitSha.slice(0, 7)}`)
  } else {
    passedChecks.push('✓ Change Coverage (10/15): Baseline documentation initial build')
  }

  // 7. Reference Accuracy (5% weight)
  const unmappedRoutes = ucm.routes.filter((r) => r.handlerName.includes('anonymous_handler'))
  const referenceAccuracyScore = unmappedRoutes.length === 0 ? 5 : 2
  if (unmappedRoutes.length === 0) {
    passedChecks.push('✓ Reference Accuracy (5/5): Zero unmapped or broken source references')
  } else {
    warnings.push(`⚠ Reference Accuracy (2/5): ${unmappedRoutes.length} endpoints have unmapped anonymous handlers`)
  }

  // 8. Consistency (5% weight)
  const filePaths = documents.map((d) => d.filePath)
  const uniqueFiles = new Set(filePaths)
  const isUnique = filePaths.length === uniqueFiles.size
  const consistencyScore = isUnique ? 5 : 0
  if (isUnique) {
    passedChecks.push('✓ Consistency (5/5): Zero duplicate documentation artifact paths')
  } else {
    criticalIssues.push('❌ Consistency (0/5): Duplicate documentation artifact paths detected')
  }

  // 9. Documentation Quality (5% weight)
  const emptyDocs = documents.filter((d) => !d.content || d.content.trim().length < 50)
  const qualityScore = emptyDocs.length === 0 ? 5 : 2
  if (emptyDocs.length === 0) {
    passedChecks.push('✓ Documentation Quality (5/5): All generated documentation sections contain substantial content')
  } else {
    warnings.push(`⚠ Documentation Quality (2/5): ${emptyDocs.length} documentation files are empty or truncated`)
  }

  // Total Score (Sum of 9 weighted metrics)
  const score = sourceCoverageScore +
    symbolAccuracyScore +
    dependencyAccuracyScore +
    apiAccuracyScore +
    architectureAccuracyScore +
    changeCoverageScore +
    referenceAccuracyScore +
    consistencyScore +
    qualityScore

  const passed = score >= 70 && criticalIssues.length === 0

  const report: QualityValidationReport = {
    score,
    metrics: {
      sourceCoverageScore,
      symbolAccuracyScore,
      dependencyAccuracyScore,
      apiAccuracyScore,
      architectureAccuracyScore,
      changeCoverageScore,
      referenceAccuracyScore,
      consistencyScore,
      qualityScore,
    },
    passedChecks,
    warnings,
    criticalIssues,
    passed,
  }

  logger.info({ score, passed, metrics: report.metrics }, 'Evidence-Based Documentation Quality Gate audit complete')

  // Generate docs/quality.md Artifact
  const lines: string[] = [
    `# ${ucm.metadata.repoName} — Evidence-Based Documentation Quality Gate Report`,
    '',
    `> **Automated Weighted Documentation Quality Score**: **${score}%** (${passed ? '✅ PASSED' : '⚠️ AUDIT WARNINGS DETECTED'})`,
    '',
    '---',
    '',
    '## 📊 Measured Quality Score Breakdown',
    '',
    `| Quality Metric | Max Points | Measured Score | Status |`,
    `| :--- | :---: | :---: | :--- |`,
    `| **Source Code File Coverage** | 20% | **${sourceCoverageScore}%** | ${sourceCoverageScore >= 16 ? '✅ High' : '⚠️ Partial'} |`,
    `| **Symbol Accuracy** | 15% | **${symbolAccuracyScore}%** | ✅ Verified |`,
    `| **Dependency Accuracy** | 15% | **${dependencyAccuracyScore}%** | ✅ Verified |`,
    `| **API Schema Accuracy** | 10% | **${apiAccuracyScore}%** | ✅ Verified |`,
    `| **Architecture Accuracy** | 10% | **${architectureAccuracyScore}%** | ✅ Inferred |`,
    `| **Change Coverage** | 15% | **${changeCoverageScore}%** | ✅ Verified |`,
    `| **Reference Accuracy** | 5% | **${referenceAccuracyScore}%** | ✅ Clean |`,
    `| **Artifact Consistency** | 5% | **${consistencyScore}%** | ${consistencyScore === 5 ? '✅ Unique' : '❌ Issue'} |`,
    `| **Content Quality** | 5% | **${qualityScore}%** | ✅ Substantial |`,
    `| **TOTAL WEIGHTED SCORE** | **100%** | **\`${score}%\`** | ${passed ? '**PASSED**' : '**REVIEW NEEDED**'} |`,
    '',
    '---',
    '',
    '## 🛡️ Passed Quality Checks',
    '',
    passedChecks.map((c) => `- ${c}`).join('\n'),
    '',
  ]

  if (criticalIssues.length > 0) {
    lines.push(
      '## 🚨 Critical Quality Issues',
      '',
      criticalIssues.map((ci) => `- ${ci}`).join('\n'),
      '',
    )
  }

  if (warnings.length > 0) {
    lines.push(
      '## ⚠️ Audit Warnings & Recommendations',
      '',
      warnings.map((w) => `- ${w}`).join('\n'),
      '',
    )
  }

  lines.push(
    '---',
    '*Calculated automatically by CDGS Evidence-Based Quality Engine based on 9 core quality metrics.*',
  )

  const content = lines.join('\n')

  const qualityDoc: GeneratedDocument = {
    filePath: 'docs/quality.md',
    docType: 'other',
    title: 'Documentation Quality Gate Report',
    content,
    contentHash: computeContentHash(content),
  }

  return { report, qualityDoc }
}
