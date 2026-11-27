import type { SyntaxNode, Tree } from 'tree-sitter'
import type {
  CodeStructures,
  SyntaxErrorItem,
  ClassStructure,
  MethodStructure,
  ParameterStructure,
  FunctionCallStructure,
  PropertyStructure,
} from './types'

/**
 * Traverses a Tree-sitter AST to collect syntax errors.
 */
export function extractSyntaxErrors(tree: Tree, _code: string): SyntaxErrorItem[] {
  const errors: SyntaxErrorItem[] = []
  if (!tree.rootNode.hasError) {
    return errors
  }

  function visit(node: SyntaxNode) {
    const isMissingNode = typeof (node as any).isMissing === 'function'
      ? (node as any).isMissing()
      : Boolean((node as any).isMissing)

    if (node.type === 'ERROR' || isMissingNode) {
      const line = node.startPosition.row + 1
      const column = node.startPosition.column + 1
      const snippet = node.text ? node.text.trim().slice(0, 40) : ''
      const msg = isMissingNode
        ? `Missing expected token near '${snippet || 'end of line'}'`
        : `Syntax error near '${snippet || 'token'}'`

      errors.push({
        message: msg,
        line,
        column,
      })
    }

    for (const child of node.children) {
      if (child && child.hasError) {
        visit(child)
      }
    }
  }

  visit(tree.rootNode)
  return errors
}

/**
 * Extracts CodeStructures from a Tree-sitter tree based on the target language.
 */
export function extractCodeStructures(tree: Tree, _code: string, language: string): CodeStructures {
  const structures: CodeStructures = {
    classes: [],
    functions: [],
    methods: [],
    imports: [],
    exports: [],
    variables: [],
    interfaces: [],
  }

  const root = tree.rootNode

  switch (language) {
    case 'javascript':
    case 'typescript':
    case 'tsx':
      extractJSorTS(root, structures, language)
      break
    case 'python':
      extractPython(root, structures)
      break
    case 'java':
      extractJava(root, structures)
      break
    default:
      extractGeneric(root, structures)
      break
  }

  return structures
}

// ----------------------------------------------------------------------------
// JavaScript / TypeScript / TSX Extractor
// ----------------------------------------------------------------------------
function extractJSorTS(node: SyntaxNode, structures: CodeStructures, _lang: string) {
  function visit(n: SyntaxNode, currentClass?: ClassStructure) {
    const startLine = n.startPosition.row + 1
    const endLine = n.endPosition.row + 1

    // 1. Class Declarations
    if (n.type === 'class_declaration' || n.type === 'class') {
      const nameNode = n.childForFieldName('name') || n.children.find((c) => c.type === 'identifier')
      const className = nameNode ? nameNode.text : 'AnonymousClass'

      let extendsClass: string | undefined
      const implementsList: string[] = []
      const heritage = n.children.find((c) => c.type === 'class_heritage')
      if (heritage) {
        heritage.children.forEach((hc) => {
          if (hc.type === 'extends_clause') {
            const extName = hc.children.find((c) => c.type === 'identifier' || c.type === 'type_identifier')
            if (extName) extendsClass = extName.text
          } else if (hc.type === 'implements_clause') {
            hc.children.forEach((imp) => {
              if (imp.type === 'type_identifier' || imp.type === 'identifier') {
                implementsList.push(imp.text)
              }
            })
          }
        })
      }

      const classObj: ClassStructure = {
        name: className,
        type: 'class',
        startLine,
        endLine,
        extends: extendsClass,
        implements: implementsList.length > 0 ? implementsList : undefined,
        methods: [],
        properties: [],
      }

      const bodyNode = n.childForFieldName('body') || n.children.find((c) => c.type === 'class_body')
      if (bodyNode) {
        for (const child of bodyNode.children) {
          if (!child) continue

          if (child.type === 'method_definition') {
            const mNameNode = child.childForFieldName('name')
            const mName = mNameNode ? mNameNode.text : 'anonymousMethod'
            const mStart = child.startPosition.row + 1
            const mEnd = child.endPosition.row + 1
            const params = extractJSParameters(child)
            const calls = extractCalls(child)

            const methodObj: MethodStructure = {
              name: mName,
              type: 'method',
              startLine: mStart,
              endLine: mEnd,
              className,
              parameters: params,
              calls,
            }
            classObj.methods.push(methodObj)
            structures.methods.push(methodObj)
          } else if (child.type === 'public_field_definition' || child.type === 'field_definition' || child.type === 'property_definition') {
            const pNameNode = child.childForFieldName('name') || child.children[0]
            if (pNameNode) {
              const typeNode = child.childForFieldName('type')
              classObj.properties.push({
                name: pNameNode.text,
                type: typeNode ? typeNode.text : undefined,
              })
            }
          }
        }
      }

      structures.classes.push(classObj)
      return
    }

    // 2. Interfaces (TypeScript)
    if (n.type === 'interface_declaration') {
      const nameNode = n.childForFieldName('name') || n.children.find((c) => c.type === 'type_identifier')
      const ifaceName = nameNode ? nameNode.text : 'AnonymousInterface'

      const fields: PropertyStructure[] = []
      const ifaceMethods: { name: string; parameters: ParameterStructure[]; returnType?: string }[] = []

      const body = n.childForFieldName('body') || n.children.find((c) => c.type === 'object_type' || c.type === 'interface_body')
      if (body) {
        body.children.forEach((c) => {
          if (c.type === 'property_signature') {
            const propName = c.childForFieldName('name')?.text || 'field'
            const propType = c.childForFieldName('type')?.text
            fields.push({ name: propName, type: propType })
          } else if (c.type === 'method_signature') {
            const mName = c.childForFieldName('name')?.text || 'method'
            const params = extractJSParameters(c)
            const retType = c.childForFieldName('type')?.text
            ifaceMethods.push({ name: mName, parameters: params, returnType: retType })
          }
        })
      }

      structures.interfaces.push({
        name: ifaceName,
        type: 'interface',
        startLine,
        endLine,
        fields,
        methods: ifaceMethods,
      })
    }

    // 3. Function Declarations
    if (n.type === 'function_declaration' || n.type === 'generator_function_declaration') {
      const nameNode = n.childForFieldName('name')
      const fnName = nameNode ? nameNode.text : 'anonymousFunction'
      const params = extractJSParameters(n)
      const calls = extractCalls(n)
      const returnTypeNode = n.childForFieldName('return_type')

      structures.functions.push({
        name: fnName,
        type: 'function',
        startLine,
        endLine,
        parameters: params,
        returnType: returnTypeNode ? returnTypeNode.text.replace(/^:\s*/, '') : undefined,
        calls,
      })
    }

    // 4. Arrow Functions / Variable Declarations (const login = () => {})
    if (n.type === 'lexical_declaration' || n.type === 'variable_declaration') {
      n.children.forEach((c) => {
        if (c.type === 'variable_declarator') {
          const nameNode = c.childForFieldName('name')
          const valueNode = c.childForFieldName('value')
          const varName = nameNode ? nameNode.text : 'var'

          if (valueNode && (valueNode.type === 'arrow_function' || valueNode.type === 'function_expression' || valueNode.type === 'function')) {
            const params = extractJSParameters(valueNode)
            const calls = extractCalls(valueNode)
            structures.functions.push({
              name: varName,
              type: 'function',
              startLine: c.startPosition.row + 1,
              endLine: c.endPosition.row + 1,
              parameters: params,
              calls,
            })
          } else {
            const kind = n.children[0]?.text || 'const'
            structures.variables.push({
              name: varName,
              type: 'variable',
              kind,
              startLine: c.startPosition.row + 1,
              endLine: c.endPosition.row + 1,
            })
          }
        }
      })
    }

    // 5. Imports
    if (n.type === 'import_statement') {
      const sourceNode = n.childForFieldName('source') || n.children.find((c) => c.type === 'string')
      const source = sourceNode ? sourceNode.text.replace(/['"]/g, '') : ''
      const symbols: string[] = []
      let isDefault = false

      const clause = n.children.find((c) => c.type === 'import_clause')
      if (clause) {
        clause.children.forEach((cc) => {
          if (cc.type === 'identifier') {
            symbols.push(cc.text)
            isDefault = true
          } else if (cc.type === 'named_imports') {
            cc.children.forEach((nic) => {
              if (nic.type === 'import_specifier') {
                const sName = nic.childForFieldName('name')?.text || nic.text
                symbols.push(sName)
              }
            })
          }
        })
      }

      structures.imports.push({
        source,
        symbols,
        isDefault,
        startLine,
        endLine,
      })
    }

    // 6. Exports
    if (n.type === 'export_statement') {
      const isDefault = n.children.some((c) => c.text === 'default')
      const declNode = n.childForFieldName('declaration') || n.children.find((c) => c.type.includes('declaration'))
      let expName = 'default'
      if (declNode) {
        const nameNode = declNode.childForFieldName('name') || declNode.children.find((c) => c.type === 'identifier')
        if (nameNode) expName = nameNode.text
      }

      structures.exports.push({
        name: expName,
        exportType: isDefault ? 'default' : 'named',
        startLine,
        endLine,
      })
    }

    for (const child of n.children) {
      if (child) visit(child, currentClass)
    }
  }

  visit(node)
}

function extractJSParameters(node: SyntaxNode): ParameterStructure[] {
  const params: ParameterStructure[] = []
  const paramsNode = node.childForFieldName('parameters') || node.children.find((c) => c.type === 'formal_parameters')

  if (paramsNode) {
    paramsNode.children.forEach((p) => {
      if (p.type === 'required_parameter' || p.type === 'optional_parameter' || p.type === 'identifier' || p.type === 'assignment_pattern') {
        const pName = p.childForFieldName('pattern')?.text || p.childForFieldName('name')?.text || p.text
        const pType = p.childForFieldName('type')?.text
        params.push({
          name: pName.split(':')[0].trim(),
          type: pType ? pType.replace(/^:\s*/, '') : undefined,
        })
      }
    })
  }

  return params
}

// ----------------------------------------------------------------------------
// Python Extractor
// ----------------------------------------------------------------------------
function extractPython(node: SyntaxNode, structures: CodeStructures) {
  function visit(n: SyntaxNode, inClass?: string) {
    const startLine = n.startPosition.row + 1
    const endLine = n.endPosition.row + 1

    // 1. Class
    if (n.type === 'class_definition') {
      const nameNode = n.childForFieldName('name')
      const className = nameNode ? nameNode.text : 'AnonymousClass'

      let extendsClass: string | undefined
      const superclasses = n.childForFieldName('superclasses')
      if (superclasses) {
        extendsClass = superclasses.text.replace(/[()]/g, '')
      }

      const classObj: ClassStructure = {
        name: className,
        type: 'class',
        startLine,
        endLine,
        extends: extendsClass,
        methods: [],
        properties: [],
      }

      const body = n.childForFieldName('body')
      if (body) {
        body.children.forEach((child) => {
          if (child.type === 'function_definition') {
            const mName = child.childForFieldName('name')?.text || 'method'
            const params = extractPyParameters(child)
            const calls = extractCalls(child)

            const methodObj: MethodStructure = {
              name: mName,
              type: 'method',
              startLine: child.startPosition.row + 1,
              endLine: child.endPosition.row + 1,
              className,
              parameters: params,
              calls,
            }
            classObj.methods.push(methodObj)
            structures.methods.push(methodObj)
          }
        })
      }

      structures.classes.push(classObj)
      return
    }

    // 2. Top-level Functions
    if (n.type === 'function_definition' && !inClass) {
      const fnName = n.childForFieldName('name')?.text || 'anonymous_function'
      const params = extractPyParameters(n)
      const calls = extractCalls(n)
      const retType = n.childForFieldName('return_type')?.text

      structures.functions.push({
        name: fnName,
        type: 'function',
        startLine,
        endLine,
        parameters: params,
        returnType: retType ? retType.replace(/^->\s*/, '') : undefined,
        calls,
      })
    }

    // 3. Imports
    if (n.type === 'import_statement' || n.type === 'import_from_statement') {
      let source = ''
      const symbols: string[] = []

      if (n.type === 'import_from_statement') {
        const moduleName = n.childForFieldName('module_name')
        source = moduleName ? moduleName.text : ''
        n.children.forEach((c) => {
          if (c.type === 'import_prefix' || c.type === 'dotted_name' || c.type === 'aliased_import') {
            symbols.push(c.text)
          }
        })
      } else {
        n.children.forEach((c) => {
          if (c.type === 'dotted_name') source = c.text
        })
      }

      structures.imports.push({
        source,
        symbols,
        startLine,
        endLine,
      })
    }

    // 4. Variables
    if (n.type === 'expression_statement' && !inClass) {
      const assignment = n.children.find((c) => c.type === 'assignment')
      if (assignment) {
        const left = assignment.childForFieldName('left')
        if (left) {
          structures.variables.push({
            name: left.text,
            type: 'variable',
            kind: 'assignment',
            startLine,
            endLine,
          })
        }
      }
    }

    for (const child of n.children) {
      if (child) visit(child, inClass)
    }
  }

  visit(node)
}

function extractPyParameters(node: SyntaxNode): ParameterStructure[] {
  const params: ParameterStructure[] = []
  const paramsNode = node.childForFieldName('parameters')
  if (paramsNode) {
    paramsNode.children.forEach((p) => {
      if (p.type === 'identifier' || p.type === 'typed_parameter' || p.type === 'default_parameter') {
        const name = p.childForFieldName('name')?.text || p.text.split(':')[0].split('=')[0].trim()
        const type = p.childForFieldName('type')?.text
        if (name !== 'self' && name !== 'cls') {
          params.push({ name, type })
        }
      }
    })
  }
  return params
}

// ----------------------------------------------------------------------------
// Java Extractor
// ----------------------------------------------------------------------------
function extractJava(node: SyntaxNode, structures: CodeStructures) {
  function visit(n: SyntaxNode) {
    const startLine = n.startPosition.row + 1
    const endLine = n.endPosition.row + 1

    // 1. Class
    if (n.type === 'class_declaration') {
      const nameNode = n.childForFieldName('name')
      const className = nameNode ? nameNode.text : 'AnonymousClass'

      let extendsClass: string | undefined
      const implementsList: string[] = []

      const superclass = n.childForFieldName('superclass')
      if (superclass) extendsClass = superclass.text.replace(/^extends\s*/, '')

      const superinterfaces = n.childForFieldName('interfaces')
      if (superinterfaces) {
        superinterfaces.children.forEach((si) => {
          if (si.type === 'type_identifier') implementsList.push(si.text)
        })
      }

      const classObj: ClassStructure = {
        name: className,
        type: 'class',
        startLine,
        endLine,
        extends: extendsClass,
        implements: implementsList.length > 0 ? implementsList : undefined,
        methods: [],
        properties: [],
      }

      const body = n.childForFieldName('body')
      if (body) {
        body.children.forEach((child) => {
          if (child.type === 'method_declaration') {
            const mName = child.childForFieldName('name')?.text || 'method'
            const params = extractJavaParameters(child)
            const calls = extractCalls(child)
            const retType = child.childForFieldName('type')?.text

            let visibility = 'package'
            const modifiers = child.children.find((c) => c.type === 'modifiers')
            if (modifiers) {
              if (modifiers.text.includes('public')) visibility = 'public'
              else if (modifiers.text.includes('private')) visibility = 'private'
              else if (modifiers.text.includes('protected')) visibility = 'protected'
            }

            const methodObj: MethodStructure = {
              name: mName,
              type: 'method',
              startLine: child.startPosition.row + 1,
              endLine: child.endPosition.row + 1,
              className,
              parameters: params,
              returnType: retType,
              visibility,
              calls,
            }
            classObj.methods.push(methodObj)
            structures.methods.push(methodObj)
          } else if (child.type === 'field_declaration') {
            const fType = child.childForFieldName('type')?.text
            const declarator = child.children.find((c) => c.type === 'variable_declarator')
            const fName = declarator?.childForFieldName('name')?.text || declarator?.text || 'field'
            classObj.properties.push({ name: fName, type: fType })
          }
        })
      }

      structures.classes.push(classObj)
      return
    }

    // 2. Interface
    if (n.type === 'interface_declaration') {
      const nameNode = n.childForFieldName('name')
      const ifaceName = nameNode ? nameNode.text : 'AnonymousInterface'

      structures.interfaces.push({
        name: ifaceName,
        type: 'interface',
        startLine,
        endLine,
        fields: [],
        methods: [],
      })
    }

    // 3. Imports
    if (n.type === 'import_declaration') {
      const impPath = n.text.replace(/^import\s+/, '').replace(/;$/, '').trim()
      structures.imports.push({
        source: impPath,
        symbols: [impPath.split('.').pop() || impPath],
        startLine,
        endLine,
      })
    }

    for (const child of n.children) {
      if (child) visit(child)
    }
  }

  visit(node)
}

function extractJavaParameters(node: SyntaxNode): ParameterStructure[] {
  const params: ParameterStructure[] = []
  const paramsNode = node.childForFieldName('parameters')
  if (paramsNode) {
    paramsNode.children.forEach((p) => {
      if (p.type === 'formal_parameter') {
        const pType = p.childForFieldName('type')?.text
        const pName = p.childForFieldName('name')?.text || p.text.split(' ').pop() || 'arg'
        params.push({ name: pName, type: pType })
      }
    })
  }
  return params
}

// ----------------------------------------------------------------------------
// Generic & Function Call Extractor Helpers
// ----------------------------------------------------------------------------
function extractGeneric(_node: SyntaxNode, _structures: CodeStructures) {
}

function extractCalls(node: SyntaxNode): FunctionCallStructure[] {
  const calls: FunctionCallStructure[] = []

  function visitCalls(n: SyntaxNode) {
    if (n.type === 'call_expression' || n.type === 'method_invocation' || n.type === 'call') {
      const fnNode = n.childForFieldName('function') || n.childForFieldName('name') || n.children[0]
      if (fnNode) {
        calls.push({
          name: fnNode.text.replace(/^this\./, ''),
          line: n.startPosition.row + 1,
        })
      }
    }
    for (const child of n.children) {
      if (child) visitCalls(child)
    }
  }

  visitCalls(node)
  return calls
}
