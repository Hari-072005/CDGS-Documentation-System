import path from 'path'
import fs from 'fs/promises'
import { analyzeCode } from '../services/codeAnalyzer'
import type { SymbolIndex, SymbolItem, UCMEntity } from './ucm.types'
import { logger } from '../logger'

/**
 * Builds a repository-wide symbol index from workspace source code files.
 */
export async function buildRepositorySymbolIndex(
  workspaceDir: string,
  sourceFiles: string[],
): Promise<SymbolIndex> {
  const index: SymbolIndex = {}

  for (const relPath of sourceFiles) {
    const fullPath = path.join(workspaceDir, relPath)
    try {
      const code = await fs.readFile(fullPath, 'utf8')
      const analysis = await analyzeCode(code, relPath)

      const fileSymbols: SymbolItem[] = []

      // 1. Classes
      for (const cls of analysis.structures.classes) {
        const item: SymbolItem = {
          id: `symbol-${relPath}-${cls.name}`,
          name: cls.name,
          type: 'class',
          filePath: relPath,
          startLine: cls.startLine,
          endLine: cls.endLine,
          language: analysis.language,
        }
        fileSymbols.push(item)

        // Class Methods
        for (const m of cls.methods) {
          const methodItem: SymbolItem = {
            id: `symbol-${relPath}-${cls.name}.${m.name}`,
            name: m.name,
            type: 'method',
            filePath: relPath,
            startLine: m.startLine,
            endLine: m.endLine,
            parent: cls.name,
            parameters: m.parameters.map((p) => ({ name: p.name, type: p.type })),
            returnType: m.returnType,
            language: analysis.language,
          }
          fileSymbols.push(methodItem)
        }
      }

      // 2. Interfaces
      for (const iface of analysis.structures.interfaces) {
        fileSymbols.push({
          id: `symbol-${relPath}-${iface.name}`,
          name: iface.name,
          type: 'interface',
          filePath: relPath,
          startLine: iface.startLine,
          endLine: iface.endLine,
          language: analysis.language,
        })
      }

      // 3. Top-Level Functions & React Components/Hooks
      for (const fn of analysis.structures.functions) {
        const isReactComponent = /^[A-Z]/.test(fn.name) && (relPath.endsWith('.jsx') || relPath.endsWith('.tsx'))
        const isHook = fn.name.startsWith('use') && fn.name.length > 3

        fileSymbols.push({
          id: `symbol-${relPath}-${fn.name}`,
          name: fn.name,
          type: isReactComponent ? 'component' : isHook ? 'hook' : 'function',
          filePath: relPath,
          startLine: fn.startLine,
          endLine: fn.endLine,
          parameters: fn.parameters.map((p) => ({ name: p.name, type: p.type })),
          returnType: fn.returnType,
          language: analysis.language,
        })
      }

      index[relPath] = fileSymbols
    } catch (err) {
      logger.debug({ err, file: relPath }, 'Skipped indexing symbols for file')
    }
  }

  return index
}

/**
 * Helper to convert UCM entities into SymbolItems if already parsed.
 */
export function convertUCMEntitiesToSymbolIndex(entities: UCMEntity[]): SymbolIndex {
  const index: SymbolIndex = {}

  for (const e of entities) {
    const file = e.filePath || 'global'
    if (!index[file]) index[file] = []

    index[file].push({
      id: e.id,
      name: e.name,
      type: e.kind,
      filePath: file,
      startLine: e.startLine || 1,
      endLine: e.endLine || 1,
      parent: e.parentId,
      parameters: e.parameters,
      returnType: e.returnType,
      dependencies: e.dependencies,
      language: e.language || 'unknown',
    })
  }

  return index
}
