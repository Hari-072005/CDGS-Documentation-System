import { z } from 'zod'

/**
 * Schema for creating a diagram.
 */
export const createDiagramSchema = z.object({
  name: z
    .string({ required_error: 'Diagram name is required.' })
    .trim()
    .min(1, 'Diagram name cannot be empty.')
    .max(150, 'Diagram name must not exceed 150 characters.'),
  description: z
    .string()
    .max(500, 'Description must not exceed 500 characters.')
    .optional()
    .default(''),
  diagram_type: z
    .string({ required_error: 'Diagram type is required.' })
    .trim()
    .min(1, 'Diagram type cannot be empty.')
    .max(60, 'Diagram type must not exceed 60 characters.'),
  mermaid_code: z
    .string({ required_error: 'Mermaid code is required.' })
    .trim()
    .min(1, 'Mermaid code cannot be empty.')
    .max(100_000, 'Mermaid code is too large (max 100KB).'),
  repository_id: z.string().uuid().optional().nullable(),
  document_id: z.string().uuid().optional().nullable(),
  section: z.string().max(100).optional(),
  caption: z.string().max(300).optional(),
  figure_number: z.string().max(50).optional(),
  project_model: z.record(z.any()).optional(),
})

export type CreateDiagramInput = z.infer<typeof createDiagramSchema>

/**
 * Schema for updating an existing diagram.
 */
export const updateDiagramSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Diagram name cannot be empty.')
    .max(150, 'Diagram name must not exceed 150 characters.')
    .optional(),
  description: z
    .string()
    .max(500, 'Description must not exceed 500 characters.')
    .optional(),
  diagram_type: z
    .string()
    .trim()
    .min(1, 'Diagram type cannot be empty.')
    .max(60, 'Diagram type must not exceed 60 characters.')
    .optional(),
  mermaid_code: z
    .string()
    .trim()
    .min(1, 'Mermaid code cannot be empty.')
    .max(100_000, 'Mermaid code is too large.')
    .optional(),
  repository_id: z.string().uuid().optional().nullable(),
  document_id: z.string().uuid().optional().nullable(),
  section: z.string().max(100).optional(),
  caption: z.string().max(300).optional(),
  figure_number: z.string().max(50).optional(),
  project_model: z.record(z.any()).optional(),
})

export type UpdateDiagramInput = z.infer<typeof updateDiagramSchema>

/**
 * Schema for route parameters with diagram ID.
 */
export const diagramIdParamSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1, 'Diagram ID is required.'),
})

export type DiagramIdParam = z.infer<typeof diagramIdParamSchema>

/**
 * Schema for project analysis request.
 */
export const analyzeProjectSchema = z.object({
  repository_id: z.string().uuid().optional().nullable(),
})

export type AnalyzeProjectInput = z.infer<typeof analyzeProjectSchema>

/**
 * Schema for project diagram generation request.
 */
export const generateProjectDiagramSchema = z.object({
  diagram_type: z.string({ required_error: 'Diagram type is required.' }).min(1),
  repository_id: z.string().uuid().optional().nullable(),
  focus_module: z.string().optional(),
})

export type GenerateProjectDiagramInput = z.infer<typeof generateProjectDiagramSchema>

/**
 * Schema for natural language diagram refinement.
 */
export const refineDiagramSchema = z.object({
  current_mermaid_code: z.string({ required_error: 'Current mermaid code is required.' }).min(1),
  instruction: z.string({ required_error: 'Instruction is required.' }).min(1).max(500),
  repository_id: z.string().uuid().optional().nullable(),
})

export type RefineDiagramInput = z.infer<typeof refineDiagramSchema>

/**
 * Schema for inserting a diagram into documentation.
 */
export const insertToDocumentSchema = z.object({
  repository_id: z.string().uuid({ message: 'Valid repository ID is required.' }),
  document_id: z.string().uuid().optional().nullable(),
  new_file_path: z.string().optional(),
  title: z.string().optional(),
  section: z.string().default('append'),
  diagram_title: z.string().min(1, 'Diagram title is required.'),
  mermaid_code: z.string().min(1, 'Mermaid code is required.'),
  caption: z.string().optional().default(''),
  figure_number: z.string().optional().default('Figure 1'),
  diagram_id: z.string().uuid().optional().nullable(),
})

export type InsertToDocumentInput = z.infer<typeof insertToDocumentSchema>
