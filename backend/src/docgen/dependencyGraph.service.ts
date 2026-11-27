import type { UniversalCodeModel, DependencyGraph, DependencyNode, DependencyEdge } from './ucm.types'

/**
 * Builds a machine-readable dependency graph ({ nodes: [], edges: [] }) from the UCM and parsed ASTs.
 */
export function buildDependencyGraph(ucm: UniversalCodeModel): DependencyGraph {
  const nodesMap = new Map<string, DependencyNode>()
  const edgesMap = new Map<string, DependencyEdge>()

  // 1. Add file / module nodes
  for (const entity of ucm.entities) {
    if (entity.filePath && !nodesMap.has(entity.filePath)) {
      nodesMap.set(entity.filePath, {
        id: entity.filePath,
        name: entity.filePath,
        type: 'file',
        filePath: entity.filePath,
      })
    }

    if (!nodesMap.has(entity.id)) {
      nodesMap.set(entity.id, {
        id: entity.id,
        name: entity.name,
        type: entity.kind,
        filePath: entity.filePath,
      })
    }

    // Connect entity to parent file
    if (entity.filePath && entity.id !== entity.filePath) {
      const edgeKey = `${entity.filePath}->CONTAINS->${entity.id}`
      if (!edgesMap.has(edgeKey)) {
        edgesMap.set(edgeKey, {
          source: entity.filePath,
          target: entity.id,
          relationship: 'IMPORTS',
          file: entity.filePath,
          line: entity.startLine,
        })
      }
    }

    // Class inheritance
    if (entity.dependencies) {
      for (const dep of entity.dependencies) {
        const edgeKey = `${entity.name}->INHERITS->${dep}`
        if (!edgesMap.has(edgeKey)) {
          edgesMap.set(edgeKey, {
            source: entity.name,
            target: dep,
            relationship: 'INHERITS',
            file: entity.filePath,
            line: entity.startLine,
          })
        }
      }
    }
  }

  // 2. Add UCM explicit dependencies (IMPORTS, CALLS, ROUTES_TO, etc.)
  for (const dep of ucm.dependencies) {
    if (!nodesMap.has(dep.source)) {
      nodesMap.set(dep.source, { id: dep.source, name: dep.source, type: 'module' })
    }
    if (!nodesMap.has(dep.target)) {
      nodesMap.set(dep.target, { id: dep.target, name: dep.target, type: 'module' })
    }

    let rel: DependencyEdge['relationship'] = 'IMPORTS'
    if (dep.type === 'CALLS') rel = 'CALLS'
    else if (dep.type === 'ROUTES_TO' || dep.type === 'USES_API') rel = 'API_CALL'
    else if (dep.type === 'READS_FROM' || dep.type === 'WRITES_TO' || dep.type === 'PERSISTS') rel = 'DB_ACCESS'
    else if (dep.type === 'RENDERS') rel = 'COMPONENT_USE'

    const edgeKey = `${dep.source}->${rel}->${dep.target}`
    if (!edgesMap.has(edgeKey)) {
      edgesMap.set(edgeKey, {
        source: dep.source,
        target: dep.target,
        relationship: rel,
        file: dep.sourceFile,
        line: dep.sourceLine,
      })
    }
  }

  // 3. API Routes to Handlers & Database Tables
  for (const route of ucm.routes) {
    const routeId = `${route.method} ${route.path}`
    if (!nodesMap.has(routeId)) {
      nodesMap.set(routeId, { id: routeId, name: routeId, type: 'api_route', filePath: route.filePath })
    }

    if (route.handlerName) {
      if (!nodesMap.has(route.handlerName)) {
        nodesMap.set(route.handlerName, { id: route.handlerName, name: route.handlerName, type: 'handler', filePath: route.filePath })
      }
      const edgeKey = `${routeId}->API_CALL->${route.handlerName}`
      edgesMap.set(edgeKey, {
        source: routeId,
        target: route.handlerName,
        relationship: 'API_CALL',
        file: route.filePath,
        line: route.startLine,
      })
    }

    if (route.targetDatabaseTable) {
      if (!nodesMap.has(route.targetDatabaseTable)) {
        nodesMap.set(route.targetDatabaseTable, { id: route.targetDatabaseTable, name: route.targetDatabaseTable, type: 'database_table' })
      }
      const edgeKey = `${routeId}->DB_ACCESS->${route.targetDatabaseTable}`
      edgesMap.set(edgeKey, {
        source: routeId,
        target: route.targetDatabaseTable,
        relationship: 'DB_ACCESS',
        file: route.filePath,
        line: route.startLine,
      })
    }
  }

  return {
    nodes: Array.from(nodesMap.values()),
    edges: Array.from(edgesMap.values()),
  }
}
