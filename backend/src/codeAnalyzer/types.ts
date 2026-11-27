/**
 * Code Analyzer & Tree-sitter Types for CDGS
 */

export interface CodeLocation {
  line: number
  column: number
}

export interface SyntaxErrorItem {
  message: string
  line: number
  column: number
}

export interface ParameterStructure {
  name: string
  type?: string
  defaultValue?: string
}

export interface FunctionCallStructure {
  name: string
  line: number
}

export interface PropertyStructure {
  name: string
  type?: string
  visibility?: string
}

export interface MethodStructure {
  name: string
  type: 'method'
  startLine: number
  endLine: number
  className?: string
  parameters: ParameterStructure[]
  returnType?: string
  visibility?: string
  calls: FunctionCallStructure[]
}

export interface FunctionStructure {
  name: string
  type: 'function'
  startLine: number
  endLine: number
  parameters: ParameterStructure[]
  returnType?: string
  calls: FunctionCallStructure[]
}

export interface ClassStructure {
  name: string
  type: 'class'
  startLine: number
  endLine: number
  extends?: string
  implements?: string[]
  methods: MethodStructure[]
  properties: PropertyStructure[]
}

export interface InterfaceStructure {
  name: string
  type: 'interface'
  startLine: number
  endLine: number
  fields: PropertyStructure[]
  methods: { name: string; parameters: ParameterStructure[]; returnType?: string }[]
}

export interface VariableStructure {
  name: string
  type: 'variable'
  kind?: string
  startLine: number
  endLine: number
  dataType?: string
}

export interface ImportStructure {
  source: string
  symbols: string[]
  isDefault?: boolean
  startLine: number
  endLine: number
}

export interface ExportStructure {
  name: string
  exportType?: 'named' | 'default' | 'all'
  startLine: number
  endLine: number
}

export interface CodeStructures {
  classes: ClassStructure[]
  functions: FunctionStructure[]
  methods: MethodStructure[]
  imports: ImportStructure[]
  exports: ExportStructure[]
  variables: VariableStructure[]
  interfaces: InterfaceStructure[]
}

export interface AnalysisResult {
  success: boolean
  language: string
  hasSyntaxErrors: boolean
  errors: SyntaxErrorItem[]
  structures: CodeStructures
}

export interface ChangedStructure {
  file: string
  language: string
  structureType: 'class' | 'function' | 'method' | 'interface'
  name: string
  startLine: number
  endLine: number
  changeType: 'modified' | 'added' | 'deleted'
  parentClass?: string
}

export interface AffectedStructuresResult {
  changedFilesCount: number
  affectedStructures: ChangedStructure[]
  fileAnalyses: Record<string, AnalysisResult>
}
