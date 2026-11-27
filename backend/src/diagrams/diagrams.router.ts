import { Router } from 'express'
import { authenticate } from '../middleware/authenticate'
import {
  validateCreateDiagramBody,
  validateUpdateDiagramBody,
  validateDiagramIdParam,
  validateAnalyzeProjectBody,
  validateGenerateProjectDiagramBody,
  validateRefineDiagramBody,
  validateInsertToDocumentBody,
  listDiagramsHandler,
  getDiagramHandler,
  createDiagramHandler,
  updateDiagramHandler,
  deleteDiagramHandler,
  duplicateDiagramHandler,
  analyzeProjectHandler,
  generateProjectDiagramHandler,
  refineDiagramHandler,
  insertToDocumentHandler,
} from './diagrams.controller'

export const diagramsRouter = Router()

// All diagram operations require user authentication
diagramsRouter.use(authenticate)

/**
 * @route POST /api/v1/diagrams/analyze
 * @desc  Analyze repository project and extract structured ProjectModel with verified evidence
 */
diagramsRouter.post('/analyze', validateAnalyzeProjectBody, analyzeProjectHandler)

/**
 * @route POST /api/v1/diagrams/generate
 * @desc  Generate project-aware diagram from real repository structure
 */
diagramsRouter.post('/generate', validateGenerateProjectDiagramBody, generateProjectDiagramHandler)

/**
 * @route POST /api/v1/diagrams/refine
 * @desc  Refine diagram using natural language instruction grounded in project facts
 */
diagramsRouter.post('/refine', validateRefineDiagramBody, refineDiagramHandler)

/**
 * @route POST /api/v1/diagrams/insert-to-doc
 * @desc  Insert diagram directly into a documentation document
 */
diagramsRouter.post('/insert-to-doc', validateInsertToDocumentBody, insertToDocumentHandler)

/**
 * @route GET /api/diagrams or /api/v1/diagrams
 * @desc  List diagrams owned by current user
 */
diagramsRouter.get('/', listDiagramsHandler)

/**
 * @route POST /api/diagrams or /api/v1/diagrams
 * @desc  Create / save a new diagram
 */
diagramsRouter.post('/', validateCreateDiagramBody, createDiagramHandler)

/**
 * @route GET /api/diagrams/:id or /api/v1/diagrams/:id
 * @desc  Get a single diagram by ID
 */
diagramsRouter.get('/:id', validateDiagramIdParam, getDiagramHandler)

/**
 * @route PUT /api/diagrams/:id or /api/v1/diagrams/:id
 * @desc  Update an existing diagram
 */
diagramsRouter.put('/:id', validateDiagramIdParam, validateUpdateDiagramBody, updateDiagramHandler)

/**
 * @route DELETE /api/diagrams/:id or /api/v1/diagrams/:id
 * @desc  Delete a diagram
 */
diagramsRouter.delete('/:id', validateDiagramIdParam, deleteDiagramHandler)

/**
 * @route POST /api/diagrams/:id/duplicate or /api/v1/diagrams/:id/duplicate
 * @desc  Duplicate an existing diagram
 */
diagramsRouter.post('/:id/duplicate', validateDiagramIdParam, duplicateDiagramHandler)
