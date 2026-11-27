import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app'
import { hashPassword } from '../src/auth/session.service'

// ── In-Memory Database Store for Test Suite ────────────────────────────────

interface DbUser {
  id: string
  github_id: number | null
  github_login: string
  github_name: string | null
  github_avatar_url: string | null
  email: string | null
  password_hash: string | null
  is_active: boolean
  github_access_token_enc?: string | null
}

interface DbSession {
  id: string
  user_id: string
  session_token_hash: string
  created_at: string
  last_activity_at: string
  idle_expires_at: string
  absolute_expires_at: string
  revoked_at: string | null
  user_agent: string | null
  ip_address: string | null
}

let dbUsers: DbUser[] = []
let dbSessions: DbSession[] = []
let dbOAuthStates: { id: string; state: string; expires_at: string; created_at: string }[] = []

function createQueryBuilder(table: string) {
  let isUpdate = false
  let isDelete = false
  let isInsert = false
  let updateData: any = null
  let insertData: any = null
  const filters: Array<{ col: string; val: unknown; type: 'eq' | 'is' | 'gt' }> = []

  const builder: any = {
    select: (_fields?: string) => builder,
    eq: (col: string, val: unknown) => {
      filters.push({ col, val, type: 'eq' })
      return builder
    },
    is: (col: string, val: unknown) => {
      filters.push({ col, val, type: 'is' })
      return builder
    },
    gt: (col: string, val: unknown) => {
      filters.push({ col, val, type: 'gt' })
      return builder
    },
    insert: (data: any) => {
      isInsert = true
      insertData = data
      return builder
    },
    update: (data: any) => {
      isUpdate = true
      updateData = data
      return builder
    },
    delete: () => {
      isDelete = true
      return builder
    },
    single: async () => {
      const res = await builder.execute()
      if (res.error) return { data: null, error: res.error }
      if (!res.data || res.data.length === 0) return { data: null, error: { message: 'Row not found' } }
      return { data: res.data[0], error: null }
    },
    maybeSingle: async () => {
      const res = await builder.execute()
      if (res.error) return { data: null, error: res.error }
      return { data: res.data?.[0] || null, error: null }
    },
    then: (resolve: any, reject: any) => {
      return builder.execute().then(resolve, reject)
    },
    execute: async () => {
      if (isInsert) {
        const rows = Array.isArray(insertData) ? insertData : [insertData]
        const inserted = []
        for (const r of rows) {
          const row = { id: r.id || `uuid-${Math.random()}`, ...r }
          if (table === 'sessions') dbSessions.push(row)
          if (table === 'users') dbUsers.push(row)
          if (table === 'oauth_states') dbOAuthStates.push(row)
          inserted.push(row)
        }
        return { data: inserted, error: null }
      }

      if (isUpdate) {
        let list: any[] = []
        if (table === 'users') list = dbUsers
        else if (table === 'sessions') list = dbSessions

        const updated: any[] = []
        for (const item of list) {
          const matches = filters.every((f) => {
            if (f.type === 'eq') return item[f.col] === f.val
            if (f.type === 'is') return item[f.col] === f.val
            if (f.type === 'gt') return new Date(item[f.col]).getTime() > new Date(f.val as string).getTime()
            return true
          })
          if (matches) {
            Object.assign(item, updateData)
            updated.push({ ...item })
          }
        }
        return { data: updated, error: null }
      }

      if (isDelete) {
        if (table === 'oauth_states') {
          dbOAuthStates = dbOAuthStates.filter((item: any) => {
            const matches = filters.every((f) => item[f.col] === f.val)
            return !matches
          })
        }
        return { data: [], error: null }
      }

      // SELECT
      let list: any[] = []
      if (table === 'users') list = dbUsers
      else if (table === 'sessions') list = dbSessions
      else if (table === 'oauth_states') list = dbOAuthStates

      const results = list.filter((item) => {
        return filters.every((f) => {
          if (f.type === 'eq') return item[f.col] === f.val
          if (f.type === 'is') return item[f.col] === f.val
          if (f.type === 'gt') return new Date(item[f.col]).getTime() > new Date(f.val as string).getTime()
          return true
        })
      })
      return { data: results, error: null }
    },
  }

  return builder
}

// Mock Supabase with in-memory tables
vi.mock('../src/db/supabaseClient', () => {
  return {
    getSupabaseClient: () => ({
      from: (table: string) => createQueryBuilder(table),
    }),
  }
})

// Mock GitHub service
vi.mock('../src/github/service', () => ({
  exchangeCodeForToken: vi.fn(),
  getAuthenticatedUser: vi.fn(),
}))

const mockGitHub = await import('../src/github/service')

// ── Fixtures & Setup ───────────────────────────────────────────────────────

const TEST_PASSWORD = 'SecurePassword123!'
const MOCK_USER: DbUser = {
  id: '00000000-0000-0000-0000-000000000001',
  github_id: 123456,
  github_login: 'sessionuser',
  github_name: 'Session Test User',
  github_avatar_url: 'https://avatars.github.com/u/123456',
  email: 'sessionuser@example.com',
  password_hash: hashPassword(TEST_PASSWORD),
  is_active: true,
}

describe('Authentication & Session Management Engine', () => {
  let app: ReturnType<typeof createApp>

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-02T10:00:00.000Z'))

    dbUsers = [{ ...MOCK_USER }]
    dbSessions = []
    dbOAuthStates = []

    app = createApp()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // 1. Successful normal login creates a valid session
  it('1. Successful normal login creates a valid application session', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.data.user.email).toBe('sessionuser@example.com')
    expect(res.body.data.session).toBeDefined()
    expect(res.body.data.session.remainingIdleSeconds).toBe(30 * 60)
    expect(res.body.data.session.remainingAbsoluteSeconds).toBe(8 * 3600)

    // Check session cookie
    const cookies = res.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))
    expect(sessionCookie).toBeDefined()
    expect(sessionCookie).toContain('HttpOnly')
    expect(sessionCookie).toContain('SameSite=Lax')

    // Verify session stored server-side
    expect(dbSessions.length).toBe(1)
    expect(dbSessions[0].user_id).toBe(MOCK_USER.id)
    expect(dbSessions[0].revoked_at).toBeNull()
  })

  // 2. Successful GitHub OAuth login creates a valid application session
  it('2. Successful GitHub OAuth login creates a valid application session', async () => {
    const state = 'b'.repeat(64)
    dbOAuthStates.push({
      id: 'oauth-1',
      state,
      expires_at: new Date('2026-11-02T10:10:00.000Z').toISOString(),
      created_at: new Date().toISOString(),
    })

    vi.mocked(mockGitHub.exchangeCodeForToken).mockResolvedValueOnce('gho_mock_token_123')
    vi.mocked(mockGitHub.getAuthenticatedUser).mockResolvedValueOnce({
      id: 999999,
      login: 'oauthuser',
      name: 'OAuth User',
      avatar_url: 'https://github.com/oauthuser.png',
      email: 'oauthuser@example.com',
      two_factor_authentication: true,
    })

    const res = await request(app)
      .get(`/api/v1/auth/github/callback?code=mock_oauth_code&state=${state}`)
      .set('Cookie', `cdgs_oauth_state=${state}`)

    expect(res.status).toBe(302)
    expect(res.headers.location).toContain('/dashboard')

    const cookies = res.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))
    expect(sessionCookie).toBeDefined()

    expect(dbSessions.length).toBe(1)
    const newSession = dbSessions[0]
    expect(newSession.user_id).toBeDefined()
    expect(newSession.revoked_at).toBeNull()
  })

  // 2b. GitHub OAuth rejection when 2FA is disabled
  it('2b. GitHub OAuth is rejected when 2FA is disabled on GitHub account', async () => {
    const state = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc'
    dbOAuthStates.push({
      id: 'oauth-state-2b',
      state,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      created_at: new Date().toISOString(),
    })

    vi.mocked(mockGitHub.exchangeCodeForToken).mockResolvedValueOnce('gho_mock_token_no_2fa')
    vi.mocked(mockGitHub.getAuthenticatedUser).mockResolvedValueOnce({
      id: 888888,
      login: 'no2fa_user',
      name: 'No 2FA User',
      avatar_url: 'https://github.com/no2fa.png',
      email: 'no2fa@example.com',
      two_factor_authentication: false,
    })

    // Test API response with Accept: application/json
    const res = await request(app)
      .get(`/api/v1/auth/github/callback?code=mock_code_no_2fa&state=${state}`)
      .set('Cookie', `cdgs_oauth_state=${state}`)
      .set('Accept', 'application/json')

    expect(res.status).toBe(403)
    expect(res.body.success).toBe(false)
    expect(res.body.code).toBe('GITHUB_2FA_REQUIRED')
    expect(res.body.message).toContain('Two-factor authentication')
    expect(res.body.githubSecurityUrl).toBe('https://github.com/settings/security')

    // No session must be created
    expect(dbSessions.length).toBe(0)
  })

  // 2c. Rejection when GitHub 2FA status cannot be verified (missing or error)
  it('2c. GitHub OAuth fails closed when 2FA status cannot be verified', async () => {
    const state = 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd'
    dbOAuthStates.push({
      id: 'oauth-state-2c',
      state,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      created_at: new Date().toISOString(),
    })

    vi.mocked(mockGitHub.exchangeCodeForToken).mockResolvedValueOnce('gho_mock_token_missing_2fa')
    vi.mocked(mockGitHub.getAuthenticatedUser).mockResolvedValueOnce({
      id: 777777,
      login: 'unknown_2fa_user',
      name: 'Unknown 2FA User',
      avatar_url: 'https://github.com/unknown.png',
      email: 'unknown@example.com',
      // two_factor_authentication missing
    })

    const res = await request(app)
      .get(`/api/v1/auth/github/callback?code=mock_code_missing_2fa&state=${state}`)
      .set('Cookie', `cdgs_oauth_state=${state}`)
      .set('Accept', 'application/json')

    expect(res.status).toBe(403)
    expect(res.body.success).toBe(false)
    expect(res.body.code).toBe('GITHUB_2FA_REQUIRED')
    expect(dbSessions.length).toBe(0)
  })

  // 3. Invalid OAuth state is rejected
  it('3. Invalid OAuth state is rejected', async () => {
    const res = await request(app)
      .get('/api/v1/auth/github/callback?code=mock_code&state=invalid_or_missing_state')
      .set('Cookie', 'cdgs_oauth_state=another_state')

    expect(res.status).toBe(400)
    expect(res.body.success).toBe(false)
    expect(res.body.code).toBe('INVALID_STATE')
  })

  // 4. Valid sessions can access protected routes
  it('4. Valid sessions can access protected routes', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookies = loginRes.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))!

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookie)

    expect(meRes.status).toBe(200)
    expect(meRes.body.success).toBe(true)
    expect(meRes.body.data.user.id).toBe(MOCK_USER.id)
  })

  // 5. Sessions expire after 30 minutes of inactivity
  it('5. Sessions expire after 30 minutes of inactivity', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookies = loginRes.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))!

    // Advance time past 30 minutes without activity (e.g. 31 minutes)
    vi.advanceTimersByTime(31 * 60 * 1000)

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookie)

    expect(res.status).toBe(401)
    expect(res.body.success).toBe(false)
    expect(res.body.code).toBe('idle_timeout')
    expect(res.body.message).toContain('inactivity')
  })

  // 6. Sessions expire after 8 hours, even with continuous activity
  it('6. Sessions expire after 8 hours, even with continuous activity', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookies = loginRes.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))!

    // Perform continuous activity every 20 minutes for 7 hours 40 minutes (23 intervals)
    for (let i = 0; i < 23; i++) {
      vi.advanceTimersByTime(20 * 60 * 1000)
      const touchRes = await request(app)
        .post('/api/v1/auth/session/touch')
        .set('Cookie', sessionCookie)
      expect(touchRes.status).toBe(200)
    }

    // Now advance time 30 minutes past the absolute 8-hour limit (total elapsed: 8h 10m)
    vi.advanceTimersByTime(30 * 60 * 1000)

    const expiredRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookie)

    expect(expiredRes.status).toBe(401)
    expect(expiredRes.body.success).toBe(false)
    expect(expiredRes.body.code).toBe('absolute_timeout')
    expect(expiredRes.body.message).toContain('Maximum session lifetime')
  })

  // 7. Valid activity refreshes idle expiration
  it('7. Valid activity refreshes idle expiration', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookies = loginRes.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))!

    // Wait 25 minutes (session still alive, 5 min left of idle)
    vi.advanceTimersByTime(25 * 60 * 1000)

    // Meaningful activity touches the session
    const refreshRes = await request(app)
      .post('/api/v1/auth/session/refresh')
      .set('Cookie', sessionCookie)

    expect(refreshRes.status).toBe(200)
    expect(refreshRes.body.data.session.remainingIdleSeconds).toBe(30 * 60)

    // Advance another 20 minutes (total elapsed: 45 min from start)
    // If idle timer hadn't refreshed, it would have expired at minute 30.
    vi.advanceTimersByTime(20 * 60 * 1000)

    const checkRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookie)

    expect(checkRes.status).toBe(200)
    expect(checkRes.body.success).toBe(true)
  })

  // 8. Activity does not extend absolute expiration
  it('8. Activity does not extend absolute expiration', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookies = loginRes.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))!

    // Keep session active every 20 minutes up to 7 hours 40 minutes
    for (let i = 0; i < 23; i++) {
      vi.advanceTimersByTime(20 * 60 * 1000)
      await request(app).post('/api/v1/auth/session/touch').set('Cookie', sessionCookie)
    }
    // Advance 10 more minutes to reach 7 hours 50 minutes (10 min before 8h absolute expiry)
    vi.advanceTimersByTime(10 * 60 * 1000)

    // Refresh session — idle expiry cannot exceed the absolute deadline
    const refreshRes = await request(app)
      .post('/api/v1/auth/session/refresh')
      .set('Cookie', sessionCookie)

    expect(refreshRes.status).toBe(200)
    // Remaining idle seconds should be bounded by remaining absolute time (600s = 10 min)
    expect(refreshRes.body.data.session.remainingIdleSeconds).toBeLessThanOrEqual(10 * 60)

    // Advance 11 minutes
    vi.advanceTimersByTime(11 * 60 * 1000)

    const finalRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookie)

    expect(finalRes.status).toBe(401)
    expect(finalRes.body.code).toBe('absolute_timeout')
  })

  // 9. Expired sessions cannot access protected routes
  it('9. Expired sessions cannot access protected routes', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookies = loginRes.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))!

    // Invalidate via inactivity
    vi.advanceTimersByTime(35 * 60 * 1000)

    const res1 = await request(app).get('/api/v1/auth/me').set('Cookie', sessionCookie)
    expect(res1.status).toBe(401)

    const res2 = await request(app).post('/api/v1/auth/session/refresh').set('Cookie', sessionCookie)
    expect(res2.status).toBe(401)
  })

  // 10. Logout revokes the session and clears the cookie
  it('10. Logout revokes the session and clears the cookie', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookies = loginRes.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))!

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', sessionCookie)

    expect(logoutRes.status).toBe(200)
    expect(logoutRes.body.success).toBe(true)

    // Cookie is cleared
    const clearedCookies = logoutRes.headers['set-cookie'] as unknown as string[]
    const clearedSession = clearedCookies.find((c: string) => c.startsWith('cdgs_session='))
    expect(clearedSession).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/i)

    // Server-side session record marked revoked
    expect(dbSessions[0].revoked_at).not.toBeNull()
  })

  // 11. Revoked sessions cannot be reused
  it('11. Revoked sessions cannot be reused', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookies = loginRes.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))!

    // Logout
    await request(app).post('/api/v1/auth/logout').set('Cookie', sessionCookie)

    // Attempt reuse
    const reuseRes = await request(app).get('/api/v1/auth/me').set('Cookie', sessionCookie)
    expect(reuseRes.status).toBe(401)
    expect(reuseRes.body.code).toBe('revoked')
  })

  // 12. Unauthorized API requests return HTTP 401
  it('12. Unauthorized API requests return HTTP 401', async () => {
    const res = await request(app).get('/api/v1/auth/me')
    expect(res.status).toBe(401)
    expect(res.body.success).toBe(false)
    expect(res.body.message).toContain('Authentication required')
  })

  // 13. Multiple sessions behave correctly if supported
  it('13. Multiple sessions behave correctly and can be revoked individually or all at once', async () => {
    // Login from Device 1
    const login1 = await request(app)
      .post('/api/v1/auth/login')
      .set('User-Agent', 'Device-1-Browser')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookie1 = (login1.headers['set-cookie'] as unknown as string[]).find((c: string) => c.startsWith('cdgs_session='))!

    // Login from Device 2
    const login2 = await request(app)
      .post('/api/v1/auth/login')
      .set('User-Agent', 'Device-2-Browser')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookie2 = (login2.headers['set-cookie'] as unknown as string[]).find((c: string) => c.startsWith('cdgs_session='))!

    expect(dbSessions.length).toBe(2)

    // Both sessions can access protected routes
    const res1 = await request(app).get('/api/v1/auth/me').set('Cookie', cookie1)
    const res2 = await request(app).get('/api/v1/auth/me').set('Cookie', cookie2)
    expect(res1.status).toBe(200)
    expect(res2.status).toBe(200)

    // Revoke all sessions from Device 1
    const revokeAllRes = await request(app)
      .post('/api/v1/auth/sessions/revoke-all')
      .set('Cookie', cookie1)

    expect(revokeAllRes.status).toBe(200)

    // Neither session should be able to access protected routes now
    const after1 = await request(app).get('/api/v1/auth/me').set('Cookie', cookie1)
    const after2 = await request(app).get('/api/v1/auth/me').set('Cookie', cookie2)
    expect(after1.status).toBe(401)
    expect(after2.status).toBe(401)
  })

  // 14. Session expiration works correctly across concurrent requests
  it('14. Session expiration works correctly across concurrent requests', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@example.com', password: TEST_PASSWORD })

    const cookies = loginRes.headers['set-cookie'] as unknown as string[]
    const sessionCookie = cookies.find((c: string) => c.startsWith('cdgs_session='))!

    // Advance to exact expiration point
    vi.advanceTimersByTime(31 * 60 * 1000)

    // Fire 5 concurrent requests with the expired session
    const promises = Array.from({ length: 5 }).map(() =>
      request(app).get('/api/v1/auth/me').set('Cookie', sessionCookie),
    )

    const results = await Promise.all(promises)

    // All concurrent requests must be rejected with 401
    results.forEach((res) => {
      expect(res.status).toBe(401)
      expect(res.body.success).toBe(false)
    })
  })
})
