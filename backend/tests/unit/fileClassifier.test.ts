import { describe, it, expect } from 'vitest'
import { classifyFile, classifyWorkspaceFiles } from '../../src/docgen/fileClassifier.service'

describe('File Classification Service', () => {
  it('should correctly classify source code files', () => {
    expect(classifyFile('src/index.ts').category).toBe('SOURCE_CODE')
    expect(classifyFile('src/App.tsx').category).toBe('SOURCE_CODE')
    expect(classifyFile('UserController.java').category).toBe('SOURCE_CODE')
    expect(classifyFile('main.py').category).toBe('SOURCE_CODE')
  })

  it('should correctly classify image and media assets', () => {
    expect(classifyFile('public/11.jpg').category).toBe('ASSET')
    expect(classifyFile('assets/logo.png').category).toBe('ASSET')
    expect(classifyFile('hero.webp').category).toBe('ASSET')
    expect(classifyFile('diagram.svg').category).toBe('ASSET')
  })

  it('should correctly classify configuration and dependency metadata', () => {
    expect(classifyFile('package.json').category).toBe('DEPENDENCY_METADATA')
    expect(classifyFile('pom.xml').category).toBe('DEPENDENCY_METADATA')
    expect(classifyFile('requirements.txt').category).toBe('DEPENDENCY_METADATA')
    expect(classifyFile('tsconfig.json').category).toBe('CONFIGURATION')
    expect(classifyFile('.env').category).toBe('CONFIGURATION')
  })

  it('should correctly classify test files and build artifacts', () => {
    expect(classifyFile('src/user.test.ts').category).toBe('TEST')
    expect(classifyFile('tests/integration/api.spec.js').category).toBe('TEST')
    expect(classifyFile('node_modules/express/index.js').category).toBe('BUILD_ARTIFACT')
    expect(classifyFile('dist/bundle.js').category).toBe('BUILD_ARTIFACT')
  })

  it('should classify workspace files in batch', () => {
    const files = ['src/main.js', 'public/banner.png', 'README.md']
    const result = classifyWorkspaceFiles(files)

    expect(result['src/main.js'].category).toBe('SOURCE_CODE')
    expect(result['public/banner.png'].category).toBe('ASSET')
    expect(result['README.md'].category).toBe('DOCUMENTATION')
  })
})
