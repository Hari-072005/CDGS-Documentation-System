import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app'
import { issueJwt } from '../src/auth/auth.service'
import { generateDocumentationDocx } from '../src/docgen/docxGenerationService'

const MOCK_USER_ID = '00000000-0000-0000-0000-000000000001'
const MOCK_USER = {
  id: MOCK_USER_ID,
  github_id: 123456,
  github_login: 'docxuser',
  github_name: 'DOCX User',
  email: 'docx@example.com',
  is_active: true,
}

const { mockSupabase } = vi.hoisted(() => {
  const mock = {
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
  return { mockSupabase: mock }
})

vi.mock('../src/db/supabaseClient', () => ({
  getSupabaseClient: () => mockSupabase,
  supabase: mockSupabase,
}))

describe('Complete Word Document (.DOCX) Generation Module', () => {
  let authToken: string
  const repoId = '11111111-2222-3333-4444-555555555555'

  beforeEach(() => {
    vi.clearAllMocks()
    authToken = issueJwt(MOCK_USER_ID)
    mockSupabase.from.mockImplementation((table: string) => {
      if (table === 'users') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({ data: MOCK_USER, error: null }),
          maybeSingle: vi.fn().mockResolvedValue({ data: MOCK_USER, error: null }),
        }
      }
      if (table === 'repositories') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: {
              id: repoId,
              name: 'CDGS-Documentation-System',
              owner: 'Hari-072005',
              full_name: 'Hari-072005/CDGS-Documentation-System',
              user_id: MOCK_USER_ID,
            },
            error: null,
          }),
        }
      }
      if (table === 'documentation_versions') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          limit: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: 'version-uuid-1',
              repository_id: repoId,
              version_number: 1,
              commit_sha: 'abcdef1234567890abcdef1234567890abcdef12',
              created_at: new Date().toISOString(),
              published_at: new Date().toISOString(),
            },
            error: null,
          }),
        }
      }
      if (table === 'documents') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({
            data: [
              {
                id: 'doc-1',
                version_id: 'version-uuid-1',
                file_path: 'docs/overview.md',
                doc_type: 'overview',
                title: 'Project Overview',
                content: '# Project Overview\nContinuous documentation generation engine.',
              },
            ],
            error: null,
          }),
        }
      }
      return mockSupabase
    })
  })

  describe('docxGenerationService — Office Open XML Synthesis', () => {
    it('generates a valid, genuine Microsoft Word .docx buffer with PK zip magic header', async () => {
      const buffer = await generateDocumentationDocx({
        repoFullName: 'Hari-072005/CDGS-Documentation-System',
        commitSha: 'abcdef1234567890abcdef1234567890abcdef12',
        versionNumber: 1,
        publishedAt: new Date().toISOString(),
        documents: [
          {
            title: 'System Architecture',
            docType: 'architecture',
            filePath: 'docs/architecture.md',
            content: `# System Architecture\n\nThis is a **bold** introduction to CDGS with *italics* and \`inline code\`.\n\n### Pipeline Overview\n\n1. Webhook Ingestion\n2. Tree-sitter AST Parsing\n3. Diagram Synthesis\n\n| Subsystem | Technology | Purpose |\n|---|---|---|\n| Frontend | React + Vite | Web SPA |\n| Backend | Node.js Express | API Gateway |\n| Worker | BullMQ | Asynchronous Queue |\n\n\`\`\`typescript\nexport const CDGS_VERSION = '1.0.0'\n\`\`\`\n\n\`\`\`mermaid\ngraph TD\nA[Client] --> B[Server]\n\`\`\``,
          },
          {
            title: 'Database Schema',
            docType: 'database',
            filePath: 'docs/database.md',
            content: `# Database Schema\n\n- PostgreSQL managed storage\n- 16 relational tables\n- Foreign key constraints enforced`,
          },
        ],
      })

      expect(buffer).toBeInstanceOf(Buffer)
      expect(buffer.length).toBeGreaterThan(1000)

      // Verify genuine Office Open XML / ZIP magic byte header: PK\x03\x04 (0x50, 0x4b, 0x03, 0x04)
      expect(buffer[0]).toBe(0x50)
      expect(buffer[1]).toBe(0x4b)
      expect(buffer[2]).toBe(0x03)
      expect(buffer[3]).toBe(0x04)
    })

    it('resiliently handles missing commitSha, null dates, and empty tables without throwing', async () => {
      const buffer = await generateDocumentationDocx({
        repoFullName: 'Test/Resilient-Repo',
        commitSha: undefined,
        versionNumber: 2,
        publishedAt: undefined,
        documents: [
          {
            title: 'Overview',
            docType: 'overview',
            filePath: 'docs/overview.md',
            content: `Simple paragraph without table.`,
          },
        ],
      })

      expect(buffer).toBeInstanceOf(Buffer)
      expect(buffer.length).toBeGreaterThan(500)
      expect(buffer[0]).toBe(0x50)
      expect(buffer[1]).toBe(0x4b)
    })
  })

  describe('HTTP API Endpoints: POST /generate-docx & GET /docs/latest/docx', () => {
    it('POST /api/v1/repositories/:id/generate-docx returns binary .docx with correct headers', async () => {
      const app = createApp()

      const res = await request(app)
        .post(`/api/v1/repositories/${repoId}/generate-docx`)
        .set('Cookie', `cdgs_token=${authToken}`)
        .buffer()
        .parse((res, callback) => {
          const chunks: any[] = []
          res.on('data', (chunk) => chunks.push(chunk))
          res.on('end', () => callback(null, Buffer.concat(chunks)))
        })
        .send({})

      expect(res.status).toBe(200)
      expect(res.header['content-type']).toContain('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      expect(res.header['content-disposition']).toContain('attachment;')
      expect(res.header['content-disposition']).toContain('.docx')
      expect(res.body).toBeInstanceOf(Buffer)
      expect(res.body.length).toBeGreaterThan(500)
      expect(res.body[0]).toBe(0x50)
      expect(res.body[1]).toBe(0x4b)
    })

    it('GET /api/v1/repositories/:id/docs/latest/docx returns binary .docx for latest snapshot', async () => {
      const app = createApp()

      const res = await request(app)
        .get(`/api/v1/repositories/${repoId}/docs/latest/docx`)
        .set('Cookie', `cdgs_token=${authToken}`)
        .buffer()
        .parse((res, callback) => {
          const chunks: any[] = []
          res.on('data', (chunk) => chunks.push(chunk))
          res.on('end', () => callback(null, Buffer.concat(chunks)))
        })

      expect(res.status).toBe(200)
      expect(res.header['content-type']).toContain('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      expect(res.header['content-disposition']).toContain('.docx')
      expect(res.body).toBeInstanceOf(Buffer)
      expect(res.body.length).toBeGreaterThan(500)
      expect(res.body[0]).toBe(0x50)
      expect(res.body[1]).toBe(0x4b)
    })

    it('returns 404 when repository does not exist or user has no access', async () => {
      const app = createApp()

      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'users') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: MOCK_USER, error: null }),
            maybeSingle: vi.fn().mockResolvedValue({ data: MOCK_USER, error: null }),
          }
        }
        if (table === 'repositories') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: null, error: { message: 'Not found' } }),
          }
        }
        return mockSupabase
      })

      const res = await request(app)
        .post(`/api/v1/repositories/${repoId}/generate-docx`)
        .set('Cookie', `cdgs_token=${authToken}`)
        .send({})

      expect(res.status).toBe(404)
      expect(res.body.success).toBe(false)
      expect(res.body.error).toContain('Repository not found')
    })
  })
})
