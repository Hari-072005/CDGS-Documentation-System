import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import path from 'path'
import { createApp } from '../src/app'
import { issueJwt } from '../src/auth/auth.service'
import {
  analyzeRepositoryProject,
} from '../src/diagrams/projectAnalyzer.service'
import {
  generateProjectDiagram,
  generateSystemArchitectureDiagram,
  generateSequenceDiagram,
  generateClassDiagram,
  generateERDiagram,
  generateComponentDiagram,
  generateDeploymentDiagram,
  refineDiagramWithInstruction,
  validateMermaidSyntax,
} from '../src/diagrams/diagramGenerator.service'
import {
  analyzeProjectForUser,
  generateProjectDiagramForUser,
  refineProjectDiagramForUser,
  insertDiagramToDocumentService,
} from '../src/diagrams/diagrams.service'
import { generateDocumentationDocx } from '../src/docgen/docx.service'

const MOCK_USER_ID = '00000000-0000-0000-0000-000000000001'
const MOCK_USER = {
  id: MOCK_USER_ID,
  github_id: 123456,
  github_login: 'diagramuser',
  github_name: 'Diagram User',
  email: 'diagram@example.com',
  is_active: true,
}

const mockSupabase = {
  from: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  delete: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  single: vi.fn(),
  maybeSingle: vi.fn(),
}

vi.mock('../src/db/supabaseClient', () => ({
  getSupabaseClient: () => mockSupabase,
}))

describe('Project-Aware Diagram Generator & Analysis Engine', () => {
  const app = createApp()
  const validToken = issueJwt(MOCK_USER_ID)
  const rootDir = path.resolve(__dirname, '../../')

  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabase.from.mockReturnThis()
    mockSupabase.select.mockReturnThis()
    mockSupabase.insert.mockReturnThis()
    mockSupabase.update.mockReturnThis()
    mockSupabase.delete.mockReturnThis()
    mockSupabase.eq.mockReturnThis()
    mockSupabase.order.mockReturnThis()
    mockSupabase.limit.mockReturnThis()
    mockSupabase.single.mockResolvedValue({ data: MOCK_USER, error: null })
    mockSupabase.maybeSingle.mockResolvedValue({ data: MOCK_USER, error: null })
  })

  describe('Project Analysis Pipeline', () => {
    it('analyzes the CDGS project repository and extracts structured ProjectModel with evidence', async () => {
      const model = await analyzeRepositoryProject(rootDir, 'CDGS_finalyear')

      expect(model.projectName).toBeDefined()
      expect(model.projectType).toContain('Full-Stack Web Application')
      expect(model.technologies.primaryLanguage).toMatch(/TypeScript|JavaScript/)
      expect(model.technologies.frameworks).toContain('React')
      expect(model.technologies.frameworks).toContain('Express')
      expect(model.technologies.databases.length).toBeGreaterThan(0)
      expect(model.frontend.pages.length).toBeGreaterThan(0)
      expect(model.backend.controllers.length).toBeGreaterThan(0)
      expect(model.backend.services.length).toBeGreaterThan(0)
      expect(model.database.tables.length).toBeGreaterThan(0)
      expect(model.evidence.length).toBeGreaterThan(0)
      expect(model.dataFlows.length).toBeGreaterThan(0)

      const hasControllerEvidence = model.evidence.some((e) => e.finding.includes('Controller'))
      expect(hasControllerEvidence).toBe(true)
    })
  })

  describe('Accurate, Verified Diagram Generation', () => {
    it('generates a verified System Architecture Diagram containing real project components', async () => {
      const model = await analyzeRepositoryProject(rootDir, 'CDGS_finalyear')
      const result = generateSystemArchitectureDiagram(model)

      expect(result.diagramType).toBe('System Architecture')
      expect(result.mermaidCode).toContain('flowchart TB')
      expect(result.mermaidCode).toContain('FrontendLayer')
      expect(result.mermaidCode).toContain('BackendLayer')
      expect(result.mermaidCode).toContain('SupabaseDB')
      expect(result.verifiedComponents.length).toBeGreaterThan(0)
      expect(result.mermaidCode).not.toContain('CompilerAPI')
      expect(result.mermaidCode).not.toContain('Online Compiler')
    })

    it('generates verified Sequence Diagrams representing actual application workflows', async () => {
      const model = await analyzeRepositoryProject(rootDir, 'CDGS_finalyear')

      const authSeq = generateSequenceDiagram(model, 'Auth')
      expect(authSeq.mermaidCode).toContain('sequenceDiagram')
      expect(authSeq.mermaidCode).toContain('cdgs_token')
      expect(authSeq.mermaidCode).toContain('GitHub OAuth')

      const pipelineSeq = generateSequenceDiagram(model, 'Pipeline')
      expect(pipelineSeq.mermaidCode).toContain('sequenceDiagram')
      expect(pipelineSeq.mermaidCode).toContain('BullMQ')
      expect(pipelineSeq.mermaidCode).toContain('checkoutRepository')
    })

    it('generates verified Class and Entity Diagram based on repository code', async () => {
      const model = await analyzeRepositoryProject(rootDir, 'CDGS_finalyear')
      const classDiag = generateClassDiagram(model)

      expect(classDiag.diagramType).toBe('Class Diagram')
      expect(classDiag.mermaidCode).toContain('classDiagram')
      expect(classDiag.mermaidCode).toContain('class User')
      expect(classDiag.mermaidCode).toContain('class Repository')
      expect(classDiag.mermaidCode).toContain('class Diagram')
      expect(classDiag.mermaidCode).toContain('class Document')
    })

    it('generates verified Database ER Diagram based on SQL schema', async () => {
      const model = await analyzeRepositoryProject(rootDir, 'CDGS_finalyear')
      const erDiag = generateERDiagram(model)

      expect(erDiag.diagramType).toBe('ER / Database Diagram')
      expect(erDiag.mermaidCode).toContain('erDiagram')
      expect(erDiag.mermaidCode).toContain('USERS')
      expect(erDiag.mermaidCode).toContain('REPOSITORIES')
      expect(erDiag.mermaidCode).toContain('DOCUMENTS')
      expect(erDiag.mermaidCode).toContain('DIAGRAMS')
    })

    it('generates verified UML Component and Deployment Diagrams', async () => {
      const model = await analyzeRepositoryProject(rootDir, 'CDGS_finalyear')

      const compDiag = generateComponentDiagram(model)
      expect(compDiag.mermaidCode).toContain('flowchart LR')
      expect(compDiag.mermaidCode).toContain('UI_Module')
      expect(compDiag.mermaidCode).toContain('Pipeline_Module')

      const deployDiag = generateDeploymentDiagram(model)
      expect(deployDiag.mermaidCode).toContain('flowchart TB')
      expect(deployDiag.mermaidCode).toContain('Docker Compose')
      expect(deployDiag.mermaidCode).toContain('SupabaseCloud')
    })
  })

  describe('Mermaid Syntax Validation and Natural-Language Refinement', () => {
    it('validates Mermaid syntax structure', () => {
      expect(validateMermaidSyntax('flowchart TB\n  A --> B').isValid).toBe(true)
      expect(validateMermaidSyntax('sequenceDiagram\n  A->>B: Ping').isValid).toBe(true)
      expect(validateMermaidSyntax('invalid diagram code without header').isValid).toBe(false)
      expect(validateMermaidSyntax('flowchart TB\n  A[Missing bracket').isValid).toBe(false)
    })

    it('refines diagrams with natural language instruction while preserving verified facts', async () => {
      const model = await analyzeRepositoryProject(rootDir, 'CDGS_finalyear')
      const initial = generateSystemArchitectureDiagram(model)

      const horiz = refineDiagramWithInstruction(model, initial.mermaidCode, 'Change to horizontal layout')
      expect(horiz.refinedCode).toContain('flowchart LR')
      expect(horiz.explanation).toContain('horizontal')

      const authFocus = refineDiagramWithInstruction(model, initial.mermaidCode, 'Focus on authentication flow')
      expect(authFocus.refinedCode).toContain('sequenceDiagram')
      expect(authFocus.refinedCode).toContain('GitHub OAuth')
    })
  })

  describe('Word (.docx) Export Integration', () => {
    it('generates a valid Microsoft Word .docx buffer from documentation snapshot', async () => {
      const docxBuffer = await generateDocumentationDocx({
        repoFullName: 'test-owner/test-repo',
        commitSha: 'abcdef1234567890abcdef1234567890abcdef12',
        versionNumber: 1,
        publishedAt: new Date().toISOString(),
        documents: [
          {
            title: 'Architecture Overview',
            docType: 'architecture',
            filePath: 'docs/architecture.md',
            content: '# Architecture\n\nHigh level architecture overview.\n\n```mermaid\nflowchart LR\nClient --> Server\n```\n\n*Figure 1: Core Flow*',
          },
        ],
      })

      expect(docxBuffer).toBeInstanceOf(Buffer)
      expect(docxBuffer.length).toBeGreaterThan(1000)
    }, 15000)
  })

  describe('Diagrams API Endpoints', () => {
    it('POST /api/v1/diagrams/analyze returns ProjectModel with verified evidence', async () => {
      const res = await request(app)
        .post('/api/v1/diagrams/analyze')
        .set('Cookie', `cdgs_token=${validToken}`)
        .send({})

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data.projectModel).toBeDefined()
      expect(res.body.data.projectModel.projectName).toBeDefined()
      expect(res.body.data.projectModel.evidence.length).toBeGreaterThan(0)
    })

    it('POST /api/v1/diagrams/generate returns verified Mermaid diagram', async () => {
      const res = await request(app)
        .post('/api/v1/diagrams/generate')
        .set('Cookie', `cdgs_token=${validToken}`)
        .send({
          diagram_type: 'System Architecture',
        })

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data.mermaidCode).toContain('flowchart')
      expect(res.body.data.verifiedComponents.length).toBeGreaterThan(0)
    })

    it('POST /api/v1/diagrams/refine modifies diagram layout grounded in project facts', async () => {
      const res = await request(app)
        .post('/api/v1/diagrams/refine')
        .set('Cookie', `cdgs_token=${validToken}`)
        .send({
          current_mermaid_code: 'flowchart TB\n  Client --> Server',
          instruction: 'Make it horizontal layout',
        })

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data.refinedCode).toContain('flowchart LR')
    })

    it('GET /api/v1/repositories/:id/diagram-options returns diagram types with availability, evidence & preview', async () => {
      const mockRepo = {
        id: '11111111-2222-3333-4444-555555555555',
        user_id: MOCK_USER_ID,
        full_name: 'testowner/CDGS_finalyear',
        name: 'CDGS_finalyear',
      }
      mockSupabase.maybeSingle.mockResolvedValueOnce({ data: mockRepo, error: null })

      const res = await request(app)
        .get(`/api/v1/repositories/${mockRepo.id}/diagram-options`)
        .set('Cookie', `cdgs_token=${validToken}`)

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data.diagrams).toBeInstanceOf(Array)
      expect(res.body.data.diagrams.length).toBe(7)

      const arch = res.body.data.diagrams.find((d: any) => d.id === 'system_architecture')
      expect(arch).toBeDefined()
      expect(arch.available).toBe(true)
      expect(arch.aiRecommended).toBe(true)
      expect(arch.previewMermaid).toContain('flowchart')

      const seq = res.body.data.diagrams.find((d: any) => d.id === 'uml_sequence')
      expect(seq).toBeDefined()
      expect(seq.targetDocument).toBe('docs/architecture.md')
    })
  })

  describe('Diagram Selection Grounding & Figure Numbering', () => {
    it('generates only user-approved diagrams and numbers figures without duplicates', async () => {
      const { generateAndPersistDocumentation } = await import('../src/docgen/docgen.service')
      const mockChangeSet = {
        beforeSha: '0000000000000000000000000000000000000000',
        afterSha: 'abcdef1234567890abcdef1234567890abcdef12',
        files: [],
        summary: { added: 0, modified: 0, deleted: 0 },
      }

      mockSupabase.maybeSingle.mockResolvedValue({
        data: { id: 'repo-123', user_id: MOCK_USER_ID, version_number: 1 },
        error: null,
      })
      mockSupabase.single.mockResolvedValue({
        data: { id: 'version-123', version_number: 2 },
        error: null,
      })

      // Run documentation generation with custom selection: only System Architecture selected
      const result = await generateAndPersistDocumentation(
        'repo-123',
        'owner/CDGS_finalyear',
        'run-test-1',
        mockChangeSet.afterSha,
        rootDir,
        mockChangeSet,
        undefined,
        {
          mode: 'custom',
          selectedDiagramTypes: ['System Architecture'],
        },
      )

      expect(result.documents.length).toBeGreaterThan(0)
      const archDoc = result.documents.find((d) => d.filePath === 'docs/architecture.md')
      expect(archDoc).toBeDefined()
      expect(archDoc?.content).toContain('Figure 1: Verified System Architecture Diagram')
      // Sequence diagram was omitted in user selection, so its mermaid block must not be included
      expect(archDoc?.content).toContain('Sequence diagram generation was omitted')
      expect(archDoc?.content).not.toContain('Figure 2: Verified End-to-End Request Sequence Diagram')
    }, 45000)
  })
})
