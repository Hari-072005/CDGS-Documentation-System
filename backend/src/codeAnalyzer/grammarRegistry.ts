import Parser from 'tree-sitter'

// Lazy-loaded tree-sitter grammars
let JavaScriptGrammar: any = null
let TypeScriptGrammar: any = null
let TSXGrammar: any = null
let JavaGrammar: any = null
let PythonGrammar: any = null

function loadGrammars() {
  if (!JavaScriptGrammar) {
    try {
      JavaScriptGrammar = require('tree-sitter-javascript')
    } catch {
      // Optional fallback
    }
  }
  if (!TypeScriptGrammar) {
    try {
      const tsPackage = require('tree-sitter-typescript')
      TypeScriptGrammar = tsPackage.typescript || tsPackage
      TSXGrammar = tsPackage.tsx || TypeScriptGrammar
    } catch {
      // Optional fallback
    }
  }
  if (!JavaGrammar) {
    try {
      JavaGrammar = require('tree-sitter-java')
    } catch {
      // Optional fallback
    }
  }
  if (!PythonGrammar) {
    try {
      PythonGrammar = require('tree-sitter-python')
    } catch {
      // Optional fallback
    }
  }
}

/** Language map registry */
const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  javascript: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  tsx: 'tsx',
  py: 'python',
  pyw: 'python',
  python: 'python',
  java: 'java',
}

/**
 * Detects language key from string (file extension, path, or language name).
 */
export function detectLanguageKey(input: string): string {
  if (!input) return 'javascript'
  const normalized = input.trim().toLowerCase()

  // 1. Direct match in alias map
  if (LANGUAGE_ALIASES[normalized]) {
    return LANGUAGE_ALIASES[normalized]
  }

  // 2. Check file extension
  const extMatch = normalized.match(/\.([a-z0-9]+)$/i)
  if (extMatch && extMatch[1]) {
    const ext = extMatch[1].toLowerCase()
    if (LANGUAGE_ALIASES[ext]) {
      return LANGUAGE_ALIASES[ext]
    }
  }

  return normalized
}

/**
 * Custom registry for adding additional Tree-sitter grammars dynamically without modifying service core.
 */
const customGrammars: Record<string, any> = {}

export function registerGrammar(languageKey: string, grammar: any): void {
  customGrammars[languageKey.toLowerCase()] = grammar
}

/**
 * Creates and configures a Tree-sitter parser instance for the requested language.
 * Returns null if language grammar is unsupported or unavailable.
 */
export function getParserForLanguage(languageOrPath: string): { parser: Parser; canonicalLanguage: string } | null {
  loadGrammars()
  const langKey = detectLanguageKey(languageOrPath)

  let grammar: any = customGrammars[langKey]

  if (!grammar) {
    switch (langKey) {
      case 'javascript':
        grammar = JavaScriptGrammar
        break
      case 'typescript':
        grammar = TypeScriptGrammar
        break
      case 'tsx':
        grammar = TSXGrammar
        break
      case 'java':
        grammar = JavaGrammar
        break
      case 'python':
        grammar = PythonGrammar
        break
      default:
        return null
    }
  }

  if (!grammar) {
    return null
  }

  try {
    const parser = new Parser()
    parser.setLanguage(grammar)
    return { parser, canonicalLanguage: langKey }
  } catch (err) {
    return null
  }
}
