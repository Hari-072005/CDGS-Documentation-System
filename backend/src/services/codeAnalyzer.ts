import { getParserForLanguage, detectLanguageKey } from '../codeAnalyzer/grammarRegistry'
import { extractSyntaxErrors, extractCodeStructures } from '../codeAnalyzer/astExtractor'
import type { AnalysisResult, CodeStructures } from '../codeAnalyzer/types'
import { logger } from '../logger'

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB limit

/**
 * Primary code analysis service using Tree-sitter.
 *
 * Requirements met:
 * 1. Parses uploaded source code into Tree-sitter AST.
 * 2. Detects syntax errors with exact line and column locations.
 * 3. Determines whether the code can be successfully parsed.
 * 4. Auto-identifies programming language when possible or accepts explicit language string.
 * 5. Generates AST and extracts code structures (classes, functions, methods, variables, interfaces, imports, exports, parameters, function calls).
 * 6. Returns structured JSON format suitable for pipeline consumption.
 * 7. Never crashes on invalid code or syntax errors.
 */
export async function analyzeCode(
  code: string,
  language: string = 'auto',
): Promise<AnalysisResult> {
  const targetLanguage = detectLanguageKey(language)

  const emptyStructures: CodeStructures = {
    classes: [],
    functions: [],
    methods: [],
    imports: [],
    exports: [],
    variables: [],
    interfaces: [],
  }

  // Handle empty or whitespace-only code
  if (!code || !code.trim()) {
    return {
      success: true,
      language: targetLanguage,
      hasSyntaxErrors: false,
      errors: [],
      structures: emptyStructures,
    }
  }

  // Handle oversized code files safely
  if (Buffer.byteLength(code, 'utf8') > MAX_FILE_SIZE_BYTES) {
    logger.warn({ language: targetLanguage }, 'Code payload exceeds max limit for Tree-sitter parsing')
    return {
      success: false,
      language: targetLanguage,
      hasSyntaxErrors: false,
      errors: [
        {
          message: `File size exceeds maximum parsing limit of ${MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB`,
          line: 0,
          column: 0,
        },
      ],
      structures: emptyStructures,
    }
  }

  // Get Tree-sitter parser for target language
  const parserResult = getParserForLanguage(language)
  if (!parserResult) {
    logger.info({ language: targetLanguage }, 'Unsupported language or missing Tree-sitter grammar')
    return {
      success: false,
      language: targetLanguage,
      hasSyntaxErrors: false,
      errors: [
        {
          message: `Unsupported language or missing Tree-sitter grammar: '${language}'`,
          line: 0,
          column: 0,
        },
      ],
      structures: emptyStructures,
    }
  }

  const { parser, canonicalLanguage } = parserResult

  try {
    const tree = parser.parse(code)

    // 1. Detect syntax errors
    const errors = extractSyntaxErrors(tree, code)
    const hasSyntaxErrors = errors.length > 0

    // 2. Extract code structures
    const structures = extractCodeStructures(tree, code, canonicalLanguage)

    return {
      success: !hasSyntaxErrors,
      language: canonicalLanguage,
      hasSyntaxErrors,
      errors,
      structures,
    }
  } catch (err: any) {
    logger.error({ err, language: canonicalLanguage }, 'Tree-sitter parser exception')
    return {
      success: false,
      language: canonicalLanguage,
      hasSyntaxErrors: true,
      errors: [
        {
          message: `Parsing error: ${err.message || 'Tree-sitter parse exception'}`,
          line: 1,
          column: 1,
        },
      ],
      structures: emptyStructures,
    }
  }
}
