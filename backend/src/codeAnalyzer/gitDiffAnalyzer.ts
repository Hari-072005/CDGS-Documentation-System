import path from 'path'
import fs from 'fs/promises'
import { runGitCommand } from '../git/git.service'
import { analyzeCode } from '../services/codeAnalyzer'
import type { AffectedStructuresResult, ChangedStructure, AnalysisResult } from './types'
import type { ChangeSet } from '../pipeline/pipeline.types'
import { logger } from '../logger'

interface LineRange {
  startLine: number
  endLine: number
}

/**
 * Parses unified git diff stdout into changed line ranges per file.
 * Handles hunk header formats:
 * @@ -oldStart,oldLines +newStart,newLines @@
 * @@ -oldStart +newStart,newLines @@
 * @@ -oldStart,oldLines +newStart @@
 */
export function parseGitDiffHunks(diffStdout: string): Record<string, LineRange[]> {
  const fileHunks: Record<string, LineRange[]> = {}
  let currentFile: string | null = null

  const lines = diffStdout.split('\n')
  for (const line of lines) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.substring(6).trim()
      if (!fileHunks[currentFile]) {
        fileHunks[currentFile] = []
      }
      continue
    }

    if (line.startsWith('@@') && currentFile) {
      const match = line.match(/@@\s+-[0-9]+(?:,[0-9]+)?\s+\+([0-9]+)(?:,([0-9]+))?\s+@@/)
      if (match) {
        const startLine = parseInt(match[1], 10)
        const lineCount = match[2] !== undefined ? parseInt(match[2], 10) : 1
        const endLine = lineCount > 0 ? startLine + lineCount - 1 : startLine

        fileHunks[currentFile].push({ startLine, endLine })
      }
    }
  }

  return fileHunks
}

/**
 * Detects affected code structures (classes, functions, methods) across workspace files using Git diff + Tree-sitter AST.
 */
export async function detectWorkspaceChangedStructures(
  workspaceDir: string,
  beforeSha: string,
  afterSha: string,
  changeset: ChangeSet,
): Promise<AffectedStructuresResult> {
  const affectedStructures: ChangedStructure[] = []
  const fileAnalyses: Record<string, AnalysisResult> = {}

  let diffStdout = ''
  try {
    const gitDiffRes = await runGitCommand(
      ['diff', '-U0', beforeSha, afterSha],
      workspaceDir,
      60000,
      false,
    )
    diffStdout = gitDiffRes.stdout
  } catch (err) {
    logger.warn({ err, beforeSha, afterSha }, 'Failed to compute line-level git diff, fallback to modified files analysis')
  }

  const hunkMap = parseGitDiffHunks(diffStdout)

  for (const file of changeset.files) {
    if (file.status === 'deleted') continue

    const relPath = file.path
    const fullPath = path.join(workspaceDir, relPath)

    try {
      const code = await fs.readFile(fullPath, 'utf8')
      const analysis = await analyzeCode(code, relPath)
      fileAnalyses[relPath] = analysis

      const hunks = hunkMap[relPath] || []

      // If file was added or git diff hunks failed, treat all structures in file as changed
      const isNewFile = file.status === 'added' || hunks.length === 0

      // 1. Check Classes
      for (const cls of analysis.structures.classes) {
        const isAffected = isNewFile || hunks.some((h) => rangesOverlap(h.startLine, h.endLine, cls.startLine, cls.endLine))
        if (isAffected) {
          affectedStructures.push({
            file: relPath,
            language: analysis.language,
            structureType: 'class',
            name: cls.name,
            startLine: cls.startLine,
            endLine: cls.endLine,
            changeType: file.status,
          })
        }
      }

      // 2. Check Top-level Functions
      for (const fn of analysis.structures.functions) {
        const isAffected = isNewFile || hunks.some((h) => rangesOverlap(h.startLine, h.endLine, fn.startLine, fn.endLine))
        if (isAffected) {
          affectedStructures.push({
            file: relPath,
            language: analysis.language,
            structureType: 'function',
            name: fn.name,
            startLine: fn.startLine,
            endLine: fn.endLine,
            changeType: file.status,
          })
        }
      }

      // 3. Check Methods
      for (const m of analysis.structures.methods) {
        const isAffected = isNewFile || hunks.some((h) => rangesOverlap(h.startLine, h.endLine, m.startLine, m.endLine))
        if (isAffected) {
          affectedStructures.push({
            file: relPath,
            language: analysis.language,
            structureType: 'method',
            name: m.name,
            startLine: m.startLine,
            endLine: m.endLine,
            changeType: file.status,
            parentClass: m.className,
          })
        }
      }

      // 4. Check Interfaces
      for (const iface of analysis.structures.interfaces) {
        const isAffected = isNewFile || hunks.some((h) => rangesOverlap(h.startLine, h.endLine, iface.startLine, iface.endLine))
        if (isAffected) {
          affectedStructures.push({
            file: relPath,
            language: analysis.language,
            structureType: 'interface',
            name: iface.name,
            startLine: iface.startLine,
            endLine: iface.endLine,
            changeType: file.status,
          })
        }
      }
    } catch (err) {
      logger.warn({ err, file: relPath }, 'Failed to read/analyze file during changed structures detection')
    }
  }

  return {
    changedFilesCount: changeset.files.length,
    affectedStructures,
    fileAnalyses,
  }
}

/** Helper: Checks if two line ranges [aStart, aEnd] and [bStart, bEnd] overlap */
function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return Math.max(aStart, bStart) <= Math.min(aEnd, bEnd)
}
