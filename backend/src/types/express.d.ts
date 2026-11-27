import type { JwtPayload } from 'jsonwebtoken'

/**
 * Authenticated user attached to the request by the `authenticate` middleware.
 */
export interface AuthUser {
  id: string
  githubId?: number | null
  githubLogin?: string
  githubName?: string | null
  githubAvatarUrl?: string | null
  email?: string | null
}

/**
 * Active application session record stored server-side.
 */
export interface SessionRecord {
  id: string
  userId: string
  sessionTokenHash: string
  createdAt: string
  lastActivityAt: string
  idleExpiresAt: string
  absoluteExpiresAt: string
  revokedAt: string | null
  userAgent: string | null
  ipAddress: string | null
}

declare global {
  namespace Express {
    interface Request {
      /** Set by the `authenticate` middleware on protected routes. */
      user?: AuthUser
      /** Set by session-aware `authenticate` middleware on protected routes. */
      session?: SessionRecord
      /** Raw session token extracted from cookie if available. */
      sessionToken?: string
    }
    interface Response {
      /** Attached by errorHandler so pino-http logs the original error object */
      err?: Error
    }
  }
}

export type JwtUserPayload = JwtPayload & { sub: string }
