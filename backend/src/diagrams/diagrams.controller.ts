import { type Request, type Response, type NextFunction } from 'express'
import { validate } from '../middleware/validate'
import {
  createDiagramSchema,
  updateDiagramSchema,
  diagramIdParamSchema,
  analyzeProjectSchema,
  generateProjectDiagramSchema,
  refineDiagramSchema,
  insertToDocumentSchema,
  type CreateDiagramInput,
  type UpdateDiagramInput,
  type GenerateProjectDiagramInput,
  type RefineDiagramInput,
  type InsertToDocumentInput,
} from './diagrams.schema'
import {
  listUserDiagrams,
  getUserDiagramById,
  createUserDiagram,
  updateUserDiagram,
  deleteUserDiagram,
  duplicateUserDiagram,
  analyzeProjectForUser,
  generateProjectDiagramForUser,
  refineProjectDiagramForUser,
  insertDiagramToDocumentService,
} from './diagrams.service'

// Validation middleware instances
export const validateCreateDiagramBody = validate({ body: createDiagramSchema })
export const validateUpdateDiagramBody = validate({ body: updateDiagramSchema })
export const validateDiagramIdParam = validate({ params: diagramIdParamSchema })
export const validateAnalyzeProjectBody = validate({ body: analyzeProjectSchema })
export const validateGenerateProjectDiagramBody = validate({ body: generateProjectDiagramSchema })
export const validateRefineDiagramBody = validate({ body: refineDiagramSchema })
export const validateInsertToDocumentBody = validate({ body: insertToDocumentSchema })

/**
 * POST /api/v1/diagrams/analyze
 * Analyzes repository project and returns structured ProjectModel with verifiable evidence.
 */
export async function analyzeProjectHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const repositoryId = req.body.repository_id || null
    const projectModel = await analyzeProjectForUser(req.user!.id, repositoryId)
    res.json({
      success: true,
      message: 'Project analyzed successfully from repository files.',
      data: { projectModel },
    })
  } catch (err) {
    next(err)
  }
}

/**
 * POST /api/v1/diagrams/generate
 * Generates verified, project-grounded diagram from real repository structure.
 */
export async function generateProjectDiagramHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await generateProjectDiagramForUser(
      req.user!.id,
      req.body as GenerateProjectDiagramInput,
    )
    res.json({
      success: true,
      message: `${result.diagramType} generated successfully.`,
      data: result,
    })
  } catch (err) {
    next(err)
  }
}

/**
 * POST /api/v1/diagrams/refine
 * Refines existing diagram using natural language instruction while preserving verified facts.
 */
export async function refineDiagramHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await refineProjectDiagramForUser(
      req.user!.id,
      req.body as RefineDiagramInput,
    )
    res.json({
      success: true,
      message: result.explanation,
      data: result,
    })
  } catch (err) {
    next(err)
  }
}

/**
 * POST /api/v1/diagrams/insert-to-doc
 * Inserts diagram directly into a documentation document in the repository.
 */
export async function insertToDocumentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await insertDiagramToDocumentService(
      req.user!.id,
      req.body as InsertToDocumentInput,
    )
    res.status(200).json({
      success: true,
      message: 'Diagram inserted into documentation successfully.',
      data: result,
    })
  } catch (err) {
    next(err)
  }
}

/**
 * GET /api/v1/diagrams or /api/diagrams
 * List all saved diagrams for the authenticated user.
 */
export async function listDiagramsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const diagrams = await listUserDiagrams(req.user!.id)
    res.json({
      success: true,
      message: 'Diagrams retrieved successfully.',
      data: { diagrams, count: diagrams.length },
    })
  } catch (err) {
    next(err)
  }
}

/**
 * GET /api/v1/diagrams/:id or /api/diagrams/:id
 * Get a single diagram by ID for the authenticated user.
 */
export async function getDiagramHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const diagram = await getUserDiagramById(req.user!.id, req.params.id)
    res.json({
      success: true,
      message: 'Diagram retrieved successfully.',
      data: { diagram },
    })
  } catch (err) {
    next(err)
  }
}

/**
 * POST /api/v1/diagrams or /api/diagrams
 * Create a new diagram for the authenticated user.
 */
export async function createDiagramHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const diagram = await createUserDiagram(
      req.user!.id,
      req.body as CreateDiagramInput,
    )
    res.status(201).json({
      success: true,
      message: 'Diagram saved successfully.',
      data: { diagram },
    })
  } catch (err) {
    next(err)
  }
}

/**
 * PUT /api/v1/diagrams/:id or /api/diagrams/:id
 * Update an existing diagram for the authenticated user.
 */
export async function updateDiagramHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const diagram = await updateUserDiagram(
      req.user!.id,
      req.params.id,
      req.body as UpdateDiagramInput,
    )
    res.json({
      success: true,
      message: 'Diagram updated successfully.',
      data: { diagram },
    })
  } catch (err) {
    next(err)
  }
}

/**
 * DELETE /api/v1/diagrams/:id or /api/diagrams/:id
 * Delete a diagram for the authenticated user.
 */
export async function deleteDiagramHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await deleteUserDiagram(req.user!.id, req.params.id)
    res.json({
      success: true,
      message: 'Diagram deleted successfully.',
      data: null,
    })
  } catch (err) {
    next(err)
  }
}

/**
 * POST /api/v1/diagrams/:id/duplicate or /api/diagrams/:id/duplicate
 * Duplicate a diagram for the authenticated user.
 */
export async function duplicateDiagramHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const diagram = await duplicateUserDiagram(req.user!.id, req.params.id)
    res.status(201).json({
      success: true,
      message: 'Diagram duplicated successfully.',
      data: { diagram },
    })
  } catch (err) {
    next(err)
  }
}
