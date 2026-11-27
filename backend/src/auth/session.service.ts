import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'crypto'
import { config } from '../config'
import { getSupabaseClient } from '../db/supabaseClient'
import { getUserById } from './auth.service'
import { logger } from '../logger'
import { HttpError } from '../middleware/errorHandler'
import type { AuthUser, SessionRecord } from '../types/express'

export const SESSION_COOKIE_NAME = 'cdgs_session'

export interface SessionStatus {
  id: string
  createdAt: string
  lastActivityAt: string
  idleExpiresAt: string
  absoluteExpiresAt: string
  remainingIdleSeconds: number
  remainingAbsoluteSeconds: number
}

export interface ValidateSessionResult {
  valid: boolean
  reason?: 'not_found' | 'revoked' | 'idle_timeout' | 'absolute_timeout'
  session?: SessionRecord
  user?: AuthUser
}

/**
 * Generates a cryptographically secure, unpredictable 256-bit session token.
 */
export function generateSessionToken(): string {
  return randomBytes(32).toString('hex')
}

/**
 * Computes a SHA-256 hash of a session token for safe storage.
 * Only the hash is persisted to the database.
 */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/**
 * Hashes a plaintext password using crypto.scrypt with a random 16-byte salt.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const derivedKey = scryptSync(password, salt, 64)
  return `${salt}:${derivedKey.toString('hex')}`
}

/**
 * Verifies a plaintext password against a stored salt:hash string using constant-time comparison.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const [salt, key] = storedHash.split(':')
    if (!salt || !key) return false
    const keyBuffer = Buffer.from(key, 'hex')
    const derivedKey = scryptSync(password, salt, 64)
    return timingSafeEqual(keyBuffer, derivedKey)
  } catch {
    return false
  }
}

interface DbSessionRow {
  id: string | number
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

/**
 * Normalizes a database row to SessionRecord.
 */
function mapDbSession(row: DbSessionRow): SessionRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    sessionTokenHash: String(row.session_token_hash),
    createdAt: String(row.created_at),
    lastActivityAt: String(row.last_activity_at),
    idleExpiresAt: String(row.idle_expires_at),
    absoluteExpiresAt: String(row.absolute_expires_at),
    revokedAt: typeof row.revoked_at === 'string' ? row.revoked_at : null,
    userAgent: typeof row.user_agent === 'string' ? row.user_agent : null,
    ipAddress: typeof row.ip_address === 'string' ? row.ip_address : null,
  }
}

/**
 * Creates a new application session for a user.
 * Enforces:
 * - 30 minutes inactivity timeout (idle)
 * - 8 hours absolute lifetime from session creation
 */
export async function createSession(
  userId: string,
  metadata?: { userAgent?: string; ipAddress?: string },
): Promise<{ sessionToken: string; session: SessionRecord }> {
  const rawToken = generateSessionToken()
  const tokenHash = hashSessionToken(rawToken)

  const idleMinutes = config.session?.idleTimeoutMinutes ?? 30
  const absoluteHours = config.session?.absoluteTimeoutHours ?? 8

  const now = new Date()
  const idleExpiresAt = new Date(now.getTime() + idleMinutes * 60 * 1000)
  const absoluteExpiresAt = new Date(now.getTime() + absoluteHours * 60 * 60 * 1000)

  const supabase = getSupabaseClient()

  const { data, error } = await supabase
    .from('sessions')
    .insert({
      user_id: userId,
      session_token_hash: tokenHash,
      created_at: now.toISOString(),
      last_activity_at: now.toISOString(),
      idle_expires_at: idleExpiresAt.toISOString(),
      absolute_expires_at: absoluteExpiresAt.toISOString(),
      revoked_at: null,
      user_agent: metadata?.userAgent || null,
      ip_address: metadata?.ipAddress || null,
    })
    .select()
    .single()

  if (error || !data) {
    logger.error({ err: error }, 'Failed to create server-side session')
    if (error && (error.code === 'PGRST205' || error.code === '42P01' || error.message?.includes('sessions'))) {
      throw new HttpError(
        500,
        'DB_MIGRATION_REQUIRED',
        "Database table 'sessions' does not exist. Please execute db/migrations/009_auth_sessions.sql in your Supabase SQL Editor.",
      )
    }
    throw new Error('Could not create session')
  }

  const session = mapDbSession(data as unknown as DbSessionRow)
  return { sessionToken: rawToken, session }
}

/**
 * Validates a session by raw session token and updates sliding inactivity expiration.
 * Guarantees that:
 * - Inactive sessions (> 30 min) are rejected and marked revoked.
 * - Absolute lifetime (> 8 hr) is strictly enforced and cannot be extended.
 * - Concurrent updates cannot revive or improperly extend expired sessions.
 */
export async function validateAndTouchSession(
  rawToken: string,
  options?: { touch?: boolean; userAgent?: string; ipAddress?: string },
): Promise<ValidateSessionResult> {
  if (!rawToken || typeof rawToken !== 'string') {
    return { valid: false, reason: 'not_found' }
  }

  const tokenHash = hashSessionToken(rawToken)
  const supabase = getSupabaseClient()

  const { data, error } = await supabase
    .from('sessions')
    .select('*')
    .eq('session_token_hash', tokenHash)
    .maybeSingle()

  if (error || !data) {
    return { valid: false, reason: 'not_found' }
  }

  const session = mapDbSession(data as unknown as DbSessionRow)

  if (session.revokedAt) {
    return { valid: false, reason: 'revoked' }
  }

  const now = new Date()
  const absoluteEnd = new Date(session.absoluteExpiresAt)
  const idleEnd = new Date(session.idleExpiresAt)

  // Absolute expiration check: never extend 8 hours
  if (absoluteEnd.getTime() <= now.getTime()) {
    await revokeSessionById(session.id)
    return { valid: false, reason: 'absolute_timeout' }
  }

  // Idle inactivity check: 30 minutes
  if (idleEnd.getTime() <= now.getTime()) {
    await revokeSessionById(session.id)
    return { valid: false, reason: 'idle_timeout' }
  }

  // Sliding idle update: reset inactivity timer, bounded strictly by absolute expiration
  const shouldTouch = options?.touch !== false
  if (shouldTouch) {
    const idleMinutes = config.session?.idleTimeoutMinutes ?? 30
    const candidateIdle = new Date(now.getTime() + idleMinutes * 60 * 1000)
    const boundedIdle = new Date(Math.min(candidateIdle.getTime(), absoluteEnd.getTime()))

    // Atomic update guarded against concurrent expiration or revocation
    const { data: updated, error: updateError } = await supabase
      .from('sessions')
      .update({
        last_activity_at: now.toISOString(),
        idle_expires_at: boundedIdle.toISOString(),
      })
      .eq('id', session.id)
      .is('revoked_at', null)
      .gt('idle_expires_at', now.toISOString())
      .gt('absolute_expires_at', now.toISOString())
      .select()
      .maybeSingle()

    if (updateError || !updated) {
      // If concurrent request already expired or revoked the session
      return { valid: false, reason: 'idle_timeout' }
    }

    session.lastActivityAt = now.toISOString()
    session.idleExpiresAt = boundedIdle.toISOString()
  }

  const user = await getUserById(session.userId)
  if (!user) {
    return { valid: false, reason: 'not_found' }
  }

  return { valid: true, session, user }
}

/**
 * Revokes a session by its raw session token.
 */
export async function revokeSession(rawToken: string): Promise<boolean> {
  if (!rawToken) return false
  const tokenHash = hashSessionToken(rawToken)
  const supabase = getSupabaseClient()

  const { error } = await supabase
    .from('sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('session_token_hash', tokenHash)
    .is('revoked_at', null)

  return !error
}

/**
 * Revokes a session by primary key ID.
 */
export async function revokeSessionById(sessionId: string): Promise<boolean> {
  const supabase = getSupabaseClient()
  const { error } = await supabase
    .from('sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', sessionId)
    .is('revoked_at', null)

  return !error
}

/**
 * Revokes all active sessions for a given user (e.g. password change, security logout).
 */
export async function revokeAllUserSessions(userId: string): Promise<number> {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from('sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('revoked_at', null)
    .select('id')

  if (error || !data) return 0
  return data.length
}

/**
 * Returns public session timing metrics for UI countdown and warning modals.
 */
export function getSessionStatus(session: SessionRecord): SessionStatus {
  const now = Date.now()
  const idleMs = new Date(session.idleExpiresAt).getTime() - now
  const absMs = new Date(session.absoluteExpiresAt).getTime() - now

  return {
    id: session.id,
    createdAt: session.createdAt,
    lastActivityAt: session.lastActivityAt,
    idleExpiresAt: session.idleExpiresAt,
    absoluteExpiresAt: session.absoluteExpiresAt,
    remainingIdleSeconds: Math.max(0, Math.floor(idleMs / 1000)),
    remainingAbsoluteSeconds: Math.max(0, Math.floor(absMs / 1000)),
  }
}

/**
 * Sweeps expired or revoked sessions from database.
 */
export async function cleanupExpiredSessions(): Promise<void> {
  const now = new Date().toISOString()
  const supabase = getSupabaseClient()
  await supabase
    .from('sessions')
    .delete()
    .or(`absolute_expires_at.lt.${now},idle_expires_at.lt.${now},revoked_at.not.is.null`)
}

