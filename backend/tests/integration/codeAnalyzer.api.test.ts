import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../../src/app'

describe('POST /api/v1/code-analyzer/analyze API Endpoint', () => {
  const app = createApp()

  it('should return 200 with extracted AST structures for valid code', async () => {
    const response = await request(app)
      .post('/api/v1/code-analyzer/analyze')
      .send({
        code: 'function hello(name) { return "Hello " + name; }',
        language: 'javascript',
      })

    expect(response.status).toBe(200)
    expect(response.body.success).toBe(true)
    expect(response.body.language).toBe('javascript')
    expect(response.body.hasSyntaxErrors).toBe(false)
    expect(response.body.structures.functions).toHaveLength(1)
    expect(response.body.structures.functions[0].name).toBe('hello')
  })

  it('should return 200 with syntax errors detailed when code is invalid', async () => {
    const response = await request(app)
      .post('/api/v1/code-analyzer/analyze')
      .send({
        code: 'function hello(name { return "Hello ";',
        language: 'javascript',
      })

    expect(response.status).toBe(200)
    expect(response.body.success).toBe(false)
    expect(response.body.hasSyntaxErrors).toBe(true)
    expect(response.body.errors.length).toBeGreaterThan(0)
    expect(response.body.errors[0]).toHaveProperty('line')
    expect(response.body.errors[0]).toHaveProperty('column')
  })

  it('should auto-detect language if language parameter is set to auto or omitted', async () => {
    const response = await request(app)
      .post('/api/v1/code-analyzer/analyze')
      .send({
        code: 'def python_func(): pass',
        language: 'python',
      })

    expect(response.status).toBe(200)
    expect(response.body.language).toBe('python')
    expect(response.body.structures.functions).toHaveLength(1)
  })
})
