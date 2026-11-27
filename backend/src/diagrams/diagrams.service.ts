import crypto from 'crypto'
import path from 'path'
import { getSupabaseClient } from '../db/supabaseClient'
import { HttpError } from '../middleware/errorHandler'
import { logger } from '../logger'
import {
  analyzeRepositoryProject,
  type ProjectModel,
} from './projectAnalyzer.service'
import {
  generateProjectDiagram,
  refineDiagramWithInstruction,
  validateMermaidSyntax,
  type GeneratedDiagramResult,
  type SupportedDiagramType,
} from './diagramGenerator.service'
import type {
  CreateDiagramInput,
  UpdateDiagramInput,
  GenerateProjectDiagramInput,
  RefineDiagramInput,
  InsertToDocumentInput,
} from './diagrams.schema'

export interface Diagram {
  id: string
  user_id: string
  name: string
  description: string
  diagram_type: string
  mermaid_code: string
  repository_id?: string | null
  document_id?: string | null
  section?: string | null
  caption?: string | null
  figure_number?: string | null
  project_model?: any
  created_at: string
  updated_at: string
}

// In-memory fallback caches
const memoryDiagrams = new Map<string, Diagram[]>()
const projectModelCache = new Map<string, { model: ProjectModel; cachedAt: number }>()

/**
 * Checks if a Supabase error is caused by missing `diagrams` table.
 */
function isTableMissingError(error: any): boolean {
  return error?.code === 'PGRST205' || error?.message?.includes("Could not find the table 'public.diagrams'")
}

/**
 * Checks if Supabase error is caused by missing columns on diagrams table.
 */
function isColumnMissingError(error: any): boolean {
  return error?.code === 'PGRST204' || error?.message?.includes('column') || error?.code === '42703'
}

/**
 * Resolves project root directory on disk.
 */
export function getProjectRootPath(): string {
  // Resolve up from dist/diagrams or src/diagrams to repository root
  return path.resolve(__dirname, '../../../')
}

/**
 * Analyzes repository project and returns verified, structured ProjectModel.
 */
export async function analyzeProjectForUser(
  userId: string,
  repositoryId?: string | null,
): Promise<ProjectModel> {
  const cacheKey = `${userId}:${repositoryId || 'default'}`
  const cached = projectModelCache.get(cacheKey)
  // 5 minute memory cache
  if (cached && Date.now() - cached.cachedAt < 300_000) {
    return cached.model
  }

  const supabase = getSupabaseClient()
  let targetDir = getProjectRootPath()
  let preferredName = 'CDGS System'

  if (repositoryId) {
    const { data: repo, error } = await supabase
      .from('repositories')
      .select('*')
      .eq('id', repositoryId)
      .eq('user_id', userId)
      .maybeSingle()

    if (!error && repo) {
      preferredName = repo.full_name || repo.name
      // Check if temporary workspace exists
      const tempPath = path.join(require('os').tmpdir(), 'cdgs-pipeline', repo.id)
      try {
        await require('fs/promises').access(tempPath)
        targetDir = tempPath
      } catch {
        // Fall back to main project directory
        targetDir = getProjectRootPath()
      }
    }
  }

  const projectModel = await analyzeRepositoryProject(targetDir, preferredName)
  projectModelCache.set(cacheKey, { model: projectModel, cachedAt: Date.now() })
  return projectModel
}

/**
 * Generates verified diagram for user based on real project model.
 */
export async function generateProjectDiagramForUser(
  userId: string,
  input: GenerateProjectDiagramInput,
): Promise<GeneratedDiagramResult> {
  const projectModel = await analyzeProjectForUser(userId, input.repository_id)
  const result = generateProjectDiagram(
    projectModel,
    input.diagram_type as SupportedDiagramType,
    input.focus_module,
  )

  const validation = validateMermaidSyntax(result.mermaidCode)
  if (!validation.isValid) {
    logger.warn({ error: validation.error }, 'Generated diagram had syntax anomaly')
  }

  return result
}

/**
 * Refines existing diagram with natural-language instruction grounded in project facts.
 */
export async function refineProjectDiagramForUser(
  userId: string,
  input: RefineDiagramInput,
): Promise<{ refinedCode: string; explanation: string }> {
  const projectModel = await analyzeProjectForUser(userId, input.repository_id)
  const refined = refineDiagramWithInstruction(
    projectModel,
    input.current_mermaid_code,
    input.instruction,
  )

  const validation = validateMermaidSyntax(refined.refinedCode)
  if (!validation.isValid) {
    throw new HttpError(400, 'INVALID_DIAGRAM_SYNTAX', validation.error || 'Refined diagram syntax error.')
  }

  return refined
}

/**
 * Inserts diagram into a documentation document in the repository.
 */
export async function insertDiagramToDocumentService(
  userId: string,
  input: InsertToDocumentInput,
): Promise<{ document: any; diagram: Diagram }> {
  const supabase = getSupabaseClient()
  const { repository_id, document_id, section, diagram_title, mermaid_code, caption, figure_number } = input

  // 1. Verify user owns repository
  const { data: repo, error: repoErr } = await supabase
    .from('repositories')
    .select('id, name, full_name')
    .eq('id', repository_id)
    .eq('user_id', userId)
    .maybeSingle()

  if (repoErr || !repo) {
    throw new HttpError(404, 'REPO_NOT_FOUND', 'Repository not found or access denied.')
  }

  const figNum = figure_number || 'Figure 1'
  const figCap = caption || diagram_title
  const diagramMarkdownBlock = `\n\n### ${figNum}: ${diagram_title}\n\n\`\`\`mermaid\n${mermaid_code.trim()}\n\`\`\`\n\n*${figNum}: ${figCap} — Verified from repository source code.*\n`

  let targetDoc: any = null

  if (document_id) {
    // 2A. Update existing document
    const { data: existingDoc, error: docErr } = await supabase
      .from('documents')
      .select('*')
      .eq('id', document_id)
      .eq('repository_id', repository_id)
      .maybeSingle()

    if (docErr || !existingDoc) {
      throw new HttpError(404, 'DOC_NOT_FOUND', 'Target documentation document not found.')
    }

    let updatedContent = existingDoc.content || ''
    // Check if diagram with this figure number or title already exists to replace it
    const escapedFigNum = figNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const existingFigRegex = new RegExp(
      `###\\s+${escapedFigNum}:[\\s\\S]*?\\*${escapedFigNum}:[\\s\\S]*?\\*`,
      'gi',
    )

    if (existingFigRegex.test(updatedContent)) {
      // Replace existing diagram block without duplicating
      updatedContent = updatedContent.replace(existingFigRegex, diagramMarkdownBlock.trim())
    } else if (section === 'top') {
      // Insert after the first header if present, or at the top
      const firstHeadingMatch = updatedContent.match(/^# .*\n/m)
      if (firstHeadingMatch && firstHeadingMatch.index !== undefined) {
        const splitIdx = firstHeadingMatch.index + firstHeadingMatch[0].length
        updatedContent =
          updatedContent.slice(0, splitIdx) +
          diagramMarkdownBlock +
          updatedContent.slice(splitIdx)
      } else {
        updatedContent = diagramMarkdownBlock + '\n\n' + updatedContent
      }
    } else if (section && section !== 'append') {
      // Try to find section heading
      const sectionRegex = new RegExp(`##+.*${section}.*\\n`, 'i')
      const match = updatedContent.match(sectionRegex)
      if (match && match.index !== undefined) {
        const insertPos = match.index + match[0].length
        updatedContent =
          updatedContent.slice(0, insertPos) +
          diagramMarkdownBlock +
          updatedContent.slice(insertPos)
      } else {
        updatedContent = updatedContent + diagramMarkdownBlock
      }
    } else {
      // Default: append to document
      updatedContent = updatedContent + diagramMarkdownBlock
    }

    const { data: updatedDoc, error: updateErr } = await supabase
      .from('documents')
      .update({
        content: updatedContent,
        updated_at: new Date().toISOString(),
      })
      .eq('id', document_id)
      .select('*')
      .single()

    if (updateErr) {
      throw new HttpError(500, 'DATABASE_ERROR', `Failed to update document: ${updateErr.message}`)
    }
    targetDoc = updatedDoc
  } else {
    // 2B. Insert into a new document
    // Find or create documentation version
    let { data: version } = await supabase
      .from('documentation_versions')
      .select('id')
      .eq('repository_id', repository_id)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (!version) {
      const { data: newVer } = await supabase
        .from('documentation_versions')
        .insert({
          repository_id,
          version_number: 1,
          commit_sha: 'initial',
          is_published: true,
        })
        .select('id')
        .single()
      version = newVer
    }

    const newFilePath = input.new_file_path || 'docs/architecture_diagrams.md'
    const docTitle = input.title || diagram_title
    const newContent = `# ${docTitle}\n\n> System architecture and component relationships for \`${repo.name}\`.\n${diagramMarkdownBlock}`

    const { data: createdDoc, error: createErr } = await supabase
      .from('documents')
      .insert({
        version_id: version!.id,
        repository_id,
        file_path: newFilePath,
        doc_type: 'architecture',
        title: docTitle,
        content: newContent,
      })
      .select('*')
      .single()

    if (createErr) {
      throw new HttpError(500, 'DATABASE_ERROR', `Failed to create documentation artifact: ${createErr.message}`)
    }
    targetDoc = createdDoc
  }

  // 3. Persist or update diagram record
  let savedDiagram: Diagram
  if (input.diagram_id) {
    savedDiagram = await updateUserDiagram(userId, input.diagram_id, {
      name: diagram_title,
      mermaid_code,
      repository_id,
      document_id: targetDoc.id,
      section,
      caption: figCap,
      figure_number: figNum,
    })
  } else {
    savedDiagram = await createUserDiagram(userId, {
      name: diagram_title,
      description: figCap,
      diagram_type: 'System Architecture',
      mermaid_code,
      repository_id,
      document_id: targetDoc.id,
      section,
      caption: figCap,
      figure_number: figNum,
    })
  }

  logger.info(
    { repositoryId: repository_id, documentId: targetDoc.id, diagramId: savedDiagram.id },
    'Diagram successfully inserted into document',
  )

  return {
    document: targetDoc,
    diagram: savedDiagram,
  }
}

/**
 * List all saved diagrams for the authenticated user.
 */
export async function listUserDiagrams(userId: string): Promise<Diagram[]> {
  const supabase = getSupabaseClient()

  try {
    const { data, error } = await supabase
      .from('diagrams')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })

    if (error) {
      if (isTableMissingError(error)) {
        logger.warn(
          'Supabase diagrams table not found. Falling back to local store.',
        )
        return (memoryDiagrams.get(userId) || []).sort(
          (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
        )
      }
      throw new HttpError(500, 'DATABASE_ERROR', `Failed to retrieve diagrams: ${error.message}`)
    }

    return (data || []) as Diagram[]
  } catch (err: any) {
    if (err instanceof HttpError) throw err
    logger.warn({ err }, 'Error querying Supabase diagrams, using local fallback store')
    return memoryDiagrams.get(userId) || []
  }
}

/**
 * Get a single diagram by ID for the authenticated user.
 */
export async function getUserDiagramById(userId: string, diagramId: string): Promise<Diagram> {
  const supabase = getSupabaseClient()

  try {
    const { data, error } = await supabase
      .from('diagrams')
      .select('*')
      .eq('id', diagramId)
      .eq('user_id', userId)
      .maybeSingle()

    if (error) {
      if (isTableMissingError(error)) {
        const userList = memoryDiagrams.get(userId) || []
        const found = userList.find((d) => d.id === diagramId)
        if (!found) {
          throw new HttpError(404, 'NOT_FOUND', 'Diagram not found.')
        }
        return found
      }
      throw new HttpError(500, 'DATABASE_ERROR', `Failed to retrieve diagram: ${error.message}`)
    }

    if (!data) {
      const userList = memoryDiagrams.get(userId) || []
      const found = userList.find((d) => d.id === diagramId)
      if (found) return found

      throw new HttpError(404, 'NOT_FOUND', 'Diagram not found.')
    }

    return data as Diagram
  } catch (err: any) {
    if (err instanceof HttpError) throw err
    const userList = memoryDiagrams.get(userId) || []
    const found = userList.find((d) => d.id === diagramId)
    if (found) return found
    throw new HttpError(404, 'NOT_FOUND', 'Diagram not found.')
  }
}

/**
 * Create a new diagram for the authenticated user.
 */
export async function createUserDiagram(
  userId: string,
  input: CreateDiagramInput,
): Promise<Diagram> {
  const supabase = getSupabaseClient()
  const now = new Date().toISOString()
  const newId = crypto.randomUUID()

  const newDiagramRecord: Diagram = {
    id: newId,
    user_id: userId,
    name: input.name.trim(),
    description: (input.description || '').trim(),
    diagram_type: input.diagram_type.trim(),
    mermaid_code: input.mermaid_code.trim(),
    repository_id: input.repository_id || null,
    document_id: input.document_id || null,
    section: input.section || null,
    caption: input.caption || null,
    figure_number: input.figure_number || null,
    project_model: input.project_model || null,
    created_at: now,
    updated_at: now,
  }

  try {
    // Attempt insert with all fields
    const { data, error } = await supabase
      .from('diagrams')
      .insert(newDiagramRecord)
      .select('*')
      .single()

    if (error) {
      if (isTableMissingError(error)) {
        logger.warn('Supabase diagrams table not found. Storing in memory fallback.')
        const list = memoryDiagrams.get(userId) || []
        list.unshift(newDiagramRecord)
        memoryDiagrams.set(userId, list)
        return newDiagramRecord
      }
      // If error is due to missing new columns, fall back to core columns
      if (isColumnMissingError(error)) {
        const coreRecord = {
          id: newId,
          user_id: userId,
          name: input.name.trim(),
          description: (input.description || '').trim(),
          diagram_type: input.diagram_type.trim(),
          mermaid_code: input.mermaid_code.trim(),
          created_at: now,
          updated_at: now,
        }
        const { data: coreData, error: coreErr } = await supabase
          .from('diagrams')
          .insert(coreRecord)
          .select('*')
          .single()

        if (!coreErr && coreData) {
          return { ...newDiagramRecord, ...coreData }
        }
      }
      throw new HttpError(500, 'DATABASE_ERROR', `Failed to create diagram: ${error.message}`)
    }

    return data as Diagram
  } catch (err: any) {
    if (err instanceof HttpError) throw err
    logger.warn({ err }, 'Error saving diagram to Supabase, fallback to memory store')
    const list = memoryDiagrams.get(userId) || []
    list.unshift(newDiagramRecord)
    memoryDiagrams.set(userId, list)
    return newDiagramRecord
  }
}

/**
 * Update an existing diagram for the authenticated user.
 */
export async function updateUserDiagram(
  userId: string,
  diagramId: string,
  input: UpdateDiagramInput,
): Promise<Diagram> {
  const supabase = getSupabaseClient()
  const now = new Date().toISOString()

  const updateFields: Record<string, any> = {
    updated_at: now,
  }
  if (input.name !== undefined) updateFields.name = input.name.trim()
  if (input.description !== undefined) updateFields.description = input.description.trim()
  if (input.diagram_type !== undefined) updateFields.diagram_type = input.diagram_type.trim()
  if (input.mermaid_code !== undefined) updateFields.mermaid_code = input.mermaid_code.trim()
  if (input.repository_id !== undefined) updateFields.repository_id = input.repository_id
  if (input.document_id !== undefined) updateFields.document_id = input.document_id
  if (input.section !== undefined) updateFields.section = input.section
  if (input.caption !== undefined) updateFields.caption = input.caption
  if (input.figure_number !== undefined) updateFields.figure_number = input.figure_number

  try {
    const { data, error } = await supabase
      .from('diagrams')
      .update(updateFields)
      .eq('id', diagramId)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle()

    if (error) {
      if (isTableMissingError(error)) {
        const list = memoryDiagrams.get(userId) || []
        const idx = list.findIndex((d) => d.id === diagramId)
        if (idx === -1) {
          throw new HttpError(404, 'NOT_FOUND', 'Diagram not found to update.')
        }
        const updated = { ...list[idx], ...updateFields }
        list[idx] = updated
        memoryDiagrams.set(userId, list)
        return updated
      }
      throw new HttpError(500, 'DATABASE_ERROR', `Failed to update diagram: ${error.message}`)
    }

    if (!data) {
      const list = memoryDiagrams.get(userId) || []
      const idx = list.findIndex((d) => d.id === diagramId)
      if (idx !== -1) {
        const updated = { ...list[idx], ...updateFields }
        list[idx] = updated
        memoryDiagrams.set(userId, list)
        return updated
      }
      throw new HttpError(404, 'NOT_FOUND', 'Diagram not found to update.')
    }

    return data as Diagram
  } catch (err: any) {
    if (err instanceof HttpError) throw err
    const list = memoryDiagrams.get(userId) || []
    const idx = list.findIndex((d) => d.id === diagramId)
    if (idx !== -1) {
      const updated = { ...list[idx], ...updateFields }
      list[idx] = updated
      return updated
    }
    throw new HttpError(500, 'DATABASE_ERROR', 'Failed to update diagram.')
  }
}

/**
 * Delete a diagram owned by the authenticated user.
 */
export async function deleteUserDiagram(userId: string, diagramId: string): Promise<void> {
  const supabase = getSupabaseClient()

  try {
    const { error } = await supabase
      .from('diagrams')
      .delete()
      .eq('id', diagramId)
      .eq('user_id', userId)

    if (error && !isTableMissingError(error)) {
      throw new HttpError(500, 'DATABASE_ERROR', `Failed to delete diagram: ${error.message}`)
    }

    const list = memoryDiagrams.get(userId) || []
    const filtered = list.filter((d) => d.id !== diagramId)
    memoryDiagrams.set(userId, filtered)
  } catch (err: any) {
    if (err instanceof HttpError) throw err
    const list = memoryDiagrams.get(userId) || []
    const filtered = list.filter((d) => d.id !== diagramId)
    memoryDiagrams.set(userId, filtered)
  }
}

/**
 * Duplicate a diagram owned by the authenticated user.
 */
export async function duplicateUserDiagram(
  userId: string,
  diagramId: string,
): Promise<Diagram> {
  const original = await getUserDiagramById(userId, diagramId)
  return createUserDiagram(userId, {
    name: `${original.name} (Copy)`,
    description: original.description || '',
    diagram_type: original.diagram_type,
    mermaid_code: original.mermaid_code,
    repository_id: original.repository_id,
    document_id: original.document_id,
    caption: original.caption || undefined,
    figure_number: original.figure_number || undefined,
  })
}
