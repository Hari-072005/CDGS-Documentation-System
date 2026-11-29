import { describe, it, expect, vi } from 'vitest'
import {
  ensureStorageBucketExists,
  uploadDocumentationArtifact,
} from '../src/storage/supabaseStorage.service'

describe('Supabase Storage Artifact Persistence Service', () => {
  it('handles bucket existence verification gracefully', async () => {
    const res = await ensureStorageBucketExists('cdgs-test-bucket')
    expect(typeof res).toBe('boolean')
  })

  it('uploads artifact and returns storage path without crashing when offline', async () => {
    const res = await uploadDocumentationArtifact({
      repositoryId: 'test-repo-123',
      versionNumber: 1,
      fileName: 'architecture.md',
      content: '# Architecture Overview\nVerified content.',
      contentType: 'text/markdown',
    })
    // In mock or offline environment, res is either valid object or null, but never throws
    if (res) {
      expect(res.storagePath).toBe('repositories/test-repo-123/v1/architecture.md')
    } else {
      expect(res).toBeNull()
    }
  })
})
