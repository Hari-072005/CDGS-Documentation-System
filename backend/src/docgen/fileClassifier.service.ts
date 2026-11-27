import path from 'path'
import type { FileClassificationResult } from './ucm.types'

const SOURCE_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.java', '.py', '.pyw', '.go', '.rs', '.cpp',
  '.cc', '.cxx', '.hpp', '.h', '.c', '.cs',
  '.php', '.rb', '.swift', '.kt', '.sql', '.sh',
  '.bash', '.scala', '.r', '.dart',
])

const ASSET_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg',
  '.ico', '.bmp', '.tiff', '.pdf', '.zip', '.tar',
  '.gz', '.7z', '.mp4', '.webm', '.mp3', '.wav',
  '.woff', '.woff2', '.ttf', '.eot', '.rdb',
])

const DOC_EXTENSIONS = new Set(['.md', '.markdown', '.rst', '.adoc', '.txt'])

const DEPENDENCY_METADATA_FILES = new Set([
  'package.json',
  'pom.xml',
  'build.gradle',
  'requirements.txt',
  'pyproject.toml',
  'pipfile',
  'go.mod',
  'cargo.toml',
  'composer.json',
  'gemfile',
])

const CONFIG_FILES = new Set([
  'tsconfig.json',
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.js',
  'jsdoc.json',
  'dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'makefile',
  'application.properties',
  'application.yml',
  'vite.config.ts',
  'vite.config.js',
  'vitest.config.ts',
  'webpack.config.js',
])

/**
 * Classifies a workspace file path into a canonical FileCategory.
 */
export function classifyFile(filePath: string): FileClassificationResult {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase()
  const baseName = path.basename(normalized)
  const ext = path.extname(normalized)

  // 1. Build Artifacts / Ignored paths
  if (
    normalized.startsWith('node_modules/') ||
    normalized.includes('/node_modules/') ||
    normalized.startsWith('dist/') ||
    normalized.includes('/dist/') ||
    normalized.startsWith('build/') ||
    normalized.includes('/build/') ||
    normalized.startsWith('target/') ||
    normalized.includes('/target/') ||
    normalized.startsWith('.git/') ||
    normalized.includes('/.git/') ||
    normalized.startsWith('coverage/') ||
    normalized.includes('/coverage/') ||
    normalized.startsWith('.next/') ||
    normalized.includes('/.next/') ||
    baseName === 'package-lock.json' ||
    baseName === 'yarn.lock' ||
    baseName === 'pnpm-lock.yaml' ||
    baseName.endsWith('.map')
  ) {
    return { filePath, category: 'BUILD_ARTIFACT', extension: ext }
  }

  // 2. Asset files (Images, binaries, media, archives)
  if (ASSET_EXTENSIONS.has(ext)) {
    return { filePath, category: 'ASSET', extension: ext }
  }

  // 3. Tests
  if (
    baseName.includes('.test.') ||
    baseName.includes('.spec.') ||
    baseName.startsWith('test_') ||
    baseName.endsWith('test.py') ||
    baseName.endsWith('test.go') ||
    baseName.endsWith('test.java') ||
    normalized.includes('/tests/') ||
    normalized.includes('/test/') ||
    normalized.includes('/__tests__/')
  ) {
    return { filePath, category: 'TEST', extension: ext }
  }

  // 4. Dependency Metadata
  if (DEPENDENCY_METADATA_FILES.has(baseName)) {
    return { filePath, category: 'DEPENDENCY_METADATA', extension: ext }
  }

  // 5. Configuration
  if (
    CONFIG_FILES.has(baseName) ||
    baseName.startsWith('.env') ||
    baseName.endsWith('.config.js') ||
    baseName.endsWith('.config.ts')
  ) {
    return { filePath, category: 'CONFIGURATION', extension: ext }
  }

  // 6. Documentation
  if (
    DOC_EXTENSIONS.has(ext) ||
    baseName === 'license' ||
    baseName === 'readme' ||
    baseName.startsWith('readme.')
  ) {
    return { filePath, category: 'DOCUMENTATION', extension: ext }
  }

  // 7. Source Code
  if (SOURCE_EXTENSIONS.has(ext)) {
    return { filePath, category: 'SOURCE_CODE', extension: ext }
  }

  return { filePath, category: 'UNKNOWN', extension: ext }
}

/**
 * Classifies an array of relative workspace file paths.
 */
export function classifyWorkspaceFiles(files: string[]): Record<string, FileClassificationResult> {
  const result: Record<string, FileClassificationResult> = {}
  for (const f of files) {
    result[f] = classifyFile(f)
  }
  return result
}
