import { describe, it, expect } from 'vitest'
import { analyzeCode } from '../../src/services/codeAnalyzer'

describe('Tree-sitter Code Analyzer Service', () => {
  describe('JavaScript Analysis', () => {
    it('should successfully parse valid JavaScript code and extract functions and classes', async () => {
      const code = `
        import { useState } from 'react';
        
        export class UserController {
          constructor() {
            this.name = 'user';
          }
          login(user, password) {
            return true;
          }
        }

        export function calculateTotal(a, b) {
          return a + b;
        }
      `

      const result = await analyzeCode(code, 'javascript')

      expect(result.success).toBe(true)
      expect(result.hasSyntaxErrors).toBe(false)
      expect(result.language).toBe('javascript')
      expect(result.errors).toHaveLength(0)

      expect(result.structures.classes).toHaveLength(1)
      expect(result.structures.classes[0].name).toBe('UserController')
      expect(result.structures.classes[0].methods.some((m) => m.name === 'login')).toBe(true)


      expect(result.structures.functions).toHaveLength(1)
      expect(result.structures.functions[0].name).toBe('calculateTotal')
      expect(result.structures.imports).toHaveLength(1)
    })

    it('should detect syntax errors with line and column information', async () => {
      const invalidCode = `
        function brokenFunction(a, b {
          return a +
        }
      `

      const result = await analyzeCode(invalidCode, 'javascript')

      expect(result.success).toBe(false)
      expect(result.hasSyntaxErrors).toBe(true)
      expect(result.errors.length).toBeGreaterThan(0)
      expect(result.errors[0]).toHaveProperty('line')
      expect(result.errors[0]).toHaveProperty('column')
      expect(result.errors[0]).toHaveProperty('message')
    })
  })

  describe('TypeScript Analysis', () => {
    it('should parse TypeScript interfaces, classes, and types', async () => {
      const code = `
        export interface User {
          id: string;
          email: string;
        }

        export class AuthService {
          async authenticate(user: User): Promise<boolean> {
            return true;
          }
        }
      `

      const result = await analyzeCode(code, 'typescript')

      expect(result.success).toBe(true)
      expect(result.language).toBe('typescript')
      expect(result.structures.interfaces).toHaveLength(1)
      expect(result.structures.interfaces[0].name).toBe('User')
      expect(result.structures.classes).toHaveLength(1)
      expect(result.structures.classes[0].name).toBe('AuthService')
    })
  })

  describe('Java Analysis', () => {
    it('should parse Java classes and methods with start/end line numbers', async () => {
      const code = `
        package com.example;

        import java.util.List;

        public class UserController {
            public boolean login(String username, String password) {
                return true;
            }

            public void register() {
            }
        }
      `

      const result = await analyzeCode(code, 'java')

      expect(result.success).toBe(true)
      expect(result.language).toBe('java')
      expect(result.structures.classes).toHaveLength(1)
      expect(result.structures.classes[0].name).toBe('UserController')
      expect(result.structures.classes[0].methods).toHaveLength(2)
      expect(result.structures.classes[0].methods[0].name).toBe('login')
      expect(result.structures.classes[0].methods[0].startLine).toBeGreaterThan(0)
      expect(result.structures.classes[0].methods[0].endLine).toBeGreaterThan(
        result.structures.classes[0].methods[0].startLine
      )
    })
  })

  describe('Python Analysis', () => {
    it('should parse Python classes, functions, and imports', async () => {
      const code = `
import os
import sys

class DataProcessor:
    def process(self, data):
        return data

def main():
    processor = DataProcessor()
    processor.process("test")
      `

      const result = await analyzeCode(code, 'python')

      expect(result.success).toBe(true)
      expect(result.language).toBe('python')
      expect(result.structures.classes).toHaveLength(1)
      expect(result.structures.classes[0].name).toBe('DataProcessor')
      expect(result.structures.functions).toHaveLength(1)
      expect(result.structures.functions[0].name).toBe('main')
      expect(result.structures.imports).toHaveLength(2)
    })
  })

  describe('Edge Cases & Resiliency', () => {
    it('should handle empty file gracefully', async () => {
      const result = await analyzeCode('', 'javascript')

      expect(result.success).toBe(true)
      expect(result.hasSyntaxErrors).toBe(false)
      expect(result.structures.functions).toHaveLength(0)
    })

    it('should handle unsupported language gracefully', async () => {
      const result = await analyzeCode('some code', 'unsupported_lang_xyz')

      expect(result.success).toBe(false)
      expect(result.errors[0].message).toContain('Unsupported language')
    })
  })
})
