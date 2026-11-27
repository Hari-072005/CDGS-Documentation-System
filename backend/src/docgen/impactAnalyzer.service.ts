import type { DependencyGraph, ChangeImpactReport } from './ucm.types'
import type { AffectedStructuresResult } from '../codeAnalyzer/types'

/**
 * Analyzes the dependency graph to determine direct and transitive impact of changed symbols or files.
 */
export function analyzeChangeImpact(
  commitSha: string,
  affectedStructuresResult: AffectedStructuresResult,
  graph: DependencyGraph,
): ChangeImpactReport {
  const changedFilesSet = new Set<string>()
  const changedSymbolsSet = new Set<string>()

  for (const item of affectedStructuresResult.affectedStructures) {
    changedFilesSet.add(item.file)
    changedSymbolsSet.add(item.name)
  }

  const changedFiles = Array.from(changedFilesSet)
  const changedSymbols = Array.from(changedSymbolsSet)

  // Direct dependents (incoming edges to changed symbols or changed files)
  const directDependentsSet = new Set<string>()
  const transitiveDependentsSet = new Set<string>()

  // Map target -> sources (who depends on target)
  const reverseAdjacency = new Map<string, string[]>()
  for (const edge of graph.edges) {
    if (!reverseAdjacency.has(edge.target)) {
      reverseAdjacency.set(edge.target, [])
    }
    reverseAdjacency.get(edge.target)!.push(edge.source)
  }

  // Find direct dependents of changed symbols or changed files
  for (const sym of changedSymbols) {
    const callers = reverseAdjacency.get(sym) || []
    for (const caller of callers) {
      if (!changedSymbolsSet.has(caller)) {
        directDependentsSet.add(caller)
      }
    }
  }

  for (const file of changedFiles) {
    const callers = reverseAdjacency.get(file) || []
    for (const caller of callers) {
      if (!changedFilesSet.has(caller)) {
        directDependentsSet.add(caller)
      }
    }
  }

  // BFS for transitive dependents (2+ hops away)
  const queue = Array.from(directDependentsSet)
  const visited = new Set<string>([...changedSymbolsSet, ...changedFilesSet, ...directDependentsSet])

  while (queue.length > 0) {
    const current = queue.shift()!
    const upstream = reverseAdjacency.get(current) || []
    for (const u of upstream) {
      if (!visited.has(u)) {
        visited.add(u)
        transitiveDependentsSet.add(u)
        queue.push(u)
      }
    }
  }

  const directDependents = Array.from(directDependentsSet)
  const transitiveDependents = Array.from(transitiveDependentsSet)

  // Map affected documentation sections
  const affectedDocSet = new Set<string>()
  const allDocSections = [
    'overview.md',
    'architecture.md',
    'modules.md',
    'api.md',
    'database.md',
    'change-impact.md',
    'quality.md',
  ]

  for (const file of changedFiles) {
    affectedDocSet.add('modules.md')
    affectedDocSet.add('change-impact.md')
    if (file.includes('route') || file.includes('controller') || file.includes('api')) {
      affectedDocSet.add('api.md')
    }
    if (file.includes('db') || file.includes('schema') || file.includes('model') || file.endsWith('.sql')) {
      affectedDocSet.add('database.md')
    }
  }

  if (changedFiles.length > 0) {
    affectedDocSet.add('overview.md')
  }

  const affectedDocumentation = Array.from(affectedDocSet)
  const unaffectedDocumentation = allDocSections.filter((doc) => !affectedDocSet.has(doc))

  return {
    commitSha,
    changedFiles,
    changedSymbols,
    directDependents,
    transitiveDependents,
    affectedDocumentation,
    unaffectedDocumentation,
  }
}
