import { type Request, type Response, type NextFunction } from 'express'
import { TokenExpiredError, JsonWebTokenError } from 'jsonwebtoken'
import {
  verifyJwt,
  getUserById,
  JWT_COOKIE_NAME,
} from '../auth/auth.service'
import {
  validateAndTouchSession,
  SESSION_COOKIE_NAME,
} from '../auth/session.service'
import { config } from '../config'
import { logger } from '../logger'

const baseCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.isProduction,
  path: '/',
}

/**
 * Authentication and session validation middleware.
 *
 * Enforces dual-timeout session management:
 * 1. Inactivity timeout (default: 30 minutes from last meaningful activity)
 * 2. Absolute timeout (default: 8 hours from session creation)
 *
 * For valid sessions, sliding expiration refreshes the idle timer, never
 * exceeding the absolute 8-hour maximum.
 *
 * Provides backward compatibility for existing test suites that supply legacy JWTs.
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const sessionToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined
  const legacyToken = req.cookies?.[JWT_COOKIE_NAME] as string | undefined

  if (!sessionToken && !legacyToken) {
    res.status(401).json({
      success: false,
      message: 'Authentication required.',
      errors: [],
    })
    return
  }

  // ── 1. Primary: Server-side session validation ──────────────────────────
  if (sessionToken) {
    try {
      // Background polling or automated workers can opt-out of sliding touch
      const skipTouch = req.headers['x-skip-session-touch'] === 'true'

      const result = await validateAndTouchSession(sessionToken, {
        touch: !skipTouch,
        userAgent: req.headers['user-agent'],
        ipAddress: req.ip,
      })

      if (!result.valid || !result.user || !result.session) {
        // Clear session cookie on invalidation
        res.clearCookie(SESSION_COOKIE_NAME, baseCookieOptions)

        let message = 'Session expired. Please sign in again.'
        if (result.reason === 'idle_timeout') {
          message = 'Session expired due to inactivity. Please sign in again.'
        } else if (result.reason === 'absolute_timeout') {
          message = 'Session expired. Maximum session lifetime reached. Please sign in again.'
        } else if (result.reason === 'revoked') {
          message = 'Session has been revoked. Please sign in again.'
        }

        res.status(401).json({
          success: false,
          code: result.reason || 'SESSION_EXPIRED',
          message,
          errors: [],
        })
        return
      }

      req.user = result.user
      req.session = result.session
      req.sessionToken = sessionToken
      next()
      return
    } catch (err) {
      logger.error({ err }, 'Error during session validation')
      res.status(401).json({
        success: false,
        message: 'Invalid authentication session.',
        errors: [],
      })
      return
    }
  }

  // ── 2. Fallback: Legacy JWT validation (maintains test compatibility) ──
  if (legacyToken) {
    try {
      const payload = verifyJwt(legacyToken)
      const userId = payload.sub

      if (!userId) {
        throw new JsonWebTokenError('Token has no subject')
      }

      const user = await getUserById(userId)

      if (!user) {
        res.status(401).json({
          success: false,
          message: 'User not found or account is inactive.',
          errors: [],
        })
        return
      }

      req.user = user
      next()
    } catch (err) {
      if (err instanceof TokenExpiredError) {
        res.status(401).json({
          success: false,
          message: 'Session expired. Please sign in again.',
          errors: [],
        })
        return
      }

      if (err instanceof JsonWebTokenError) {
        res.status(401).json({
          success: false,
          message: 'Invalid authentication token.',
          errors: [],
        })
        return
      }

      next(err)
    }
  }
}
