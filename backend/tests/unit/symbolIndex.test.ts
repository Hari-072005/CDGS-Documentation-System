import { describe, it, expect } from 'vitest'
import { convertUCMEntitiesToSymbolIndex } from '../../src/docgen/symbolIndex.service'
import type { UCMEntity } from '../../src/docgen/ucm.types'

describe('Symbol Index Service', () => {
  it('should convert UCM entities into a structured symbol index by file', () => {
    const entities: UCMEntity[] = [
      {
        id: 'cls-1',
        name: 'UserController',
        kind: 'class',
        language: 'java',
        filePath: 'src/UserController.java',
        startLine: 1,
        endLine: 20,
      },
      {
        id: 'fn-1',
        name: 'login',
        kind: 'method',
        language: 'java',
        filePath: 'src/UserController.java',
        startLine: 5,
        endLine: 10,
        parentId: 'UserController',
      },
    ]

    const index = convertUCMEntitiesToSymbolIndex(entities)

    expect(index).toHaveProperty('src/UserController.java')
    expect(index['src/UserController.java']).toHaveLength(2)
    expect(index['src/UserController.java'][0].name).toBe('UserController')
    expect(index['src/UserController.java'][1].name).toBe('login')
  })
})
