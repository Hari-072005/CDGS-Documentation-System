import { getSupabaseClient } from '../db/supabaseClient'
import { logger } from '../logger'

export interface UploadArtifactOptions {
  repositoryId: string
  versionNumber: number
  fileName: string
  content: Buffer | string
  contentType: string
}

export interface UploadResult {
  storagePath: string
  publicUrl: string | null
}

const DEFAULT_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'cdgs-artifacts'
let bucketVerified = false

/**
 * Ensures the target Supabase Storage bucket exists.
 */
export async function ensureStorageBucketExists(bucketName = DEFAULT_BUCKET): Promise<boolean> {
  if (bucketVerified) return true
  try {
    const supabase = getSupabaseClient()
    const { data: bucket, error } = await supabase.storage.getBucket(bucketName)
    if (error || !bucket) {
      logger.info({ bucketName }, 'Supabase bucket not found, creating bucket')
      const { error: createErr } = await supabase.storage.createBucket(bucketName, {
        public: true,
      })
      if (createErr && !createErr.message?.includes('already exists')) {
        logger.warn({ err: createErr.message, bucketName }, 'Failed to create storage bucket')
        return false
      }
    }
    bucketVerified = true
    return true
  } catch (err: any) {
    logger.warn({ err: err?.message, bucketName }, 'Bucket check failed, continuing without storage error')
    return false
  }
}

/**
 * Uploads generated documentation artifacts (PDF, DOCX, Markdown, or SVG/PNG diagrams)
 * to persistent Supabase Storage, decoupling delivery from ephemeral Render disks.
 */
export async function uploadDocumentationArtifact(
  opts: UploadArtifactOptions,
  bucketName = DEFAULT_BUCKET,
): Promise<UploadResult | null> {
  const { repositoryId, versionNumber, fileName, content, contentType } = opts
  const storagePath = `repositories/${repositoryId}/v${versionNumber}/${fileName}`

  try {
    const supabase = getSupabaseClient()
    await ensureStorageBucketExists(bucketName)

    const payload = typeof content === 'string' ? Buffer.from(content, 'utf-8') : content

    const { error: uploadErr } = await supabase.storage.from(bucketName).upload(storagePath, payload, {
      contentType,
      upsert: true,
    })

    if (uploadErr) {
      logger.warn({ err: uploadErr.message, storagePath }, 'Supabase storage upload failed')
      return null
    }

    const { data: urlData } = supabase.storage.from(bucketName).getPublicUrl(storagePath)
    const publicUrl = urlData?.publicUrl || null

    logger.info({ storagePath, publicUrl, bytes: payload.length }, 'Documentation artifact persisted to Supabase Storage')
    return {
      storagePath,
      publicUrl,
    }
  } catch (err: any) {
    logger.warn({ err: err?.message, storagePath }, 'Failed to persist artifact to Supabase Storage')
    return null
  }
}

/**
 * Creates a time-limited signed URL for private artifact downloads.
 */
export async function getArtifactSignedUrl(
  storagePath: string,
  expiresInSeconds = 3600,
  bucketName = DEFAULT_BUCKET,
): Promise<string | null> {
  try {
    const supabase = getSupabaseClient()
    const { data, error } = await supabase.storage.from(bucketName).createSignedUrl(storagePath, expiresInSeconds)
    if (error || !data) {
      logger.warn({ err: error?.message, storagePath }, 'Failed to generate signed download URL')
      return null
    }
    return data.signedUrl
  } catch (err: any) {
    logger.warn({ err: err?.message, storagePath }, 'Signed URL generation error')
    return null
  }
}
