import { Router, type Request, type Response, type NextFunction } from 'express'
import { z } from 'zod'
import { analyzeCode } from '../services/codeAnalyzer'

export const codeAnalyzerRouter = Router()

const analyzeSchema = z.object({
  code: z.string({ required_error: 'Code string is required' }),
  language: z.string().optional().default('auto'),
})

/**
 * POST /api/v1/code-analyzer/analyze
 * REST API Endpoint for testing Tree-sitter Code Syntax Analysis & AST Extraction.
 */
codeAnalyzerRouter.post(
  '/analyze',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parseResult = analyzeSchema.safeParse(req.body)
      if (!parseResult.success) {
        res.status(400).json({
          success: false,
          language: req.body?.language || 'unknown',
          hasSyntaxErrors: true,
          errors: parseResult.error.errors.map((e) => ({
            message: e.message,
            line: 0,
            column: 0,
          })),
          structures: {
            classes: [],
            functions: [],
            methods: [],
            imports: [],
            exports: [],
            variables: [],
            interfaces: [],
          },
        })
        return
      }

      const { code, language } = parseResult.data
      const result = await analyzeCode(code, language)

      res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },
)
