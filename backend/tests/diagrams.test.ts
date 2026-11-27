import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app'
import { issueJwt } from '../src/auth/auth.service'

// ── Mock Supabase ─────────────────────────────────────────────────────────────

const mockSupabase = {
  from: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  delete: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  single: vi.fn(),
  maybeSingle: vi.fn(),
}

vi.mock('../src/db/supabaseClient', () => ({
  getSupabaseClient: () => mockSupabase,
}))

const MOCK_USER_ID = '00000000-0000-0000-0000-000000000001'
const MOCK_USER = {
  id: MOCK_USER_ID,
  github_id: 12345,
  github_login: 'diagramuser',
  github_name: 'Diagram User',
  email: 'diagram@example.com',
  is_active: true,
}

const mockDiagram = {
  id: '00000000-0000-0000-0000-000000000010',
  user_id: MOCK_USER_ID,
  name: 'System Architecture',
  description: 'Core CDGS Architecture',
  diagram_type: 'System Architecture',
  mermaid_code: 'flowchart TB\n  User --> API',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
}

describe('Diagrams API (/api/v1/diagrams and /api/diagrams)', () => {
  const app = createApp()
  const validToken = issueJwt(MOCK_USER_ID)
  const authCookie = `cdgs_token=${validToken}`

  beforeEach(() => {
    vi.clearAllMocks()
    mockSupabase.from.mockReturnThis()
    mockSupabase.select.mockReturnThis()
    mockSupabase.insert.mockReturnThis()
    mockSupabase.update.mockReturnThis()
    mockSupabase.delete.mockReturnThis()
    mockSupabase.eq.mockReturnThis()
    mockSupabase.order.mockReturnThis()
    mockSupabase.single.mockReset()
    mockSupabase.maybeSingle.mockReset()
  })

  function mockAuthUser() {
    mockSupabase.single.mockResolvedValueOnce({ data: MOCK_USER, error: null })
  }

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/diagrams')
    expect(res.status).toBe(401)
    expect(res.body.success).toBe(false)
  })

  it('rejects diagram creation with missing fields', async () => {
    mockAuthUser()
    const res = await request(app)
      .post('/api/v1/diagrams')
      .set('Cookie', authCookie)
      .send({ name: 'Incomplete Diagram' })

    expect(res.status).toBe(400)
    expect(res.body.success).toBe(false)
  })

  it('creates a new diagram with valid input', async () => {
    mockAuthUser()
    mockSupabase.single.mockResolvedValueOnce({ data: mockDiagram, error: null })

    const res = await request(app)
      .post('/api/v1/diagrams')
      .set('Cookie', authCookie)
      .send({
        name: 'System Architecture',
        description: 'Core CDGS Architecture',
        diagram_type: 'System Architecture',
        mermaid_code: 'flowchart TB\n  User --> API',
      })

    expect(res.status).toBe(201)
    expect(res.body.success).toBe(true)
    expect(res.body.data.diagram.name).toBe('System Architecture')
  })

  it('lists saved diagrams for user', async () => {
    mockAuthUser()
    mockSupabase.order.mockResolvedValueOnce({ data: [mockDiagram], error: null })

    const res = await request(app)
      .get('/api/v1/diagrams')
      .set('Cookie', authCookie)

    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.data.diagrams).toHaveLength(1)
  })

  it('retrieves single diagram by ID', async () => {
    mockAuthUser()
    mockSupabase.maybeSingle.mockResolvedValueOnce({ data: mockDiagram, error: null })

    const res = await request(app)
      .get(`/api/v1/diagrams/${mockDiagram.id}`)
      .set('Cookie', authCookie)

    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.data.diagram.id).toBe(mockDiagram.id)
  })

  it('updates diagram with PUT', async () => {
    mockAuthUser()
    const updated = { ...mockDiagram, name: 'Updated Architecture' }
    mockSupabase.maybeSingle.mockResolvedValueOnce({ data: updated, error: null })

    const res = await request(app)
      .put(`/api/v1/diagrams/${mockDiagram.id}`)
      .set('Cookie', authCookie)
      .send({ name: 'Updated Architecture' })

    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.data.diagram.name).toBe('Updated Architecture')
  })

  it('duplicates diagram with POST /:id/duplicate', async () => {
    mockAuthUser()
    // 1st query: getUserDiagramById -> maybeSingle
    mockSupabase.maybeSingle.mockResolvedValueOnce({ data: mockDiagram, error: null })
    // 2nd query: createUserDiagram -> single
    const copy = { ...mockDiagram, id: 'copy-id', name: 'System Architecture (Copy)' }
    mockSupabase.single.mockResolvedValueOnce({ data: copy, error: null })

    const res = await request(app)
      .post(`/api/v1/diagrams/${mockDiagram.id}/duplicate`)
      .set('Cookie', authCookie)

    expect(res.status).toBe(201)
    expect(res.body.success).toBe(true)
    expect(res.body.data.diagram.name).toBe('System Architecture (Copy)')
  })

  it('deletes diagram with DELETE /:id', async () => {
    mockAuthUser()
    // For deleteUserDiagram: supabase.from('diagrams').delete().eq().eq()
    // By keeping mockSupabase.eq returning mockSupabase, and resolving the promise:
    const deleteChain = {
      eq: vi.fn().mockResolvedValue({ error: null }),
    }
    mockSupabase.delete.mockReturnValueOnce(deleteChain)

    const res = await request(app)
      .delete(`/api/v1/diagrams/${mockDiagram.id}`)
      .set('Cookie', authCookie)

    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
  })

  it('supports alias /api/diagrams endpoint', async () => {
    mockAuthUser()
    mockSupabase.order.mockResolvedValueOnce({ data: [mockDiagram], error: null })

    const res = await request(app)
      .get('/api/diagrams')
      .set('Cookie', authCookie)

    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
  })
})
