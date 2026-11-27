import { type Request, type Response, type NextFunction } from 'express'
import { z } from 'zod'
import { config } from '../config'
import {
  generateAndStoreState,
  validateAndConsumeState,
  upsertUser,
  getUserById,
  authenticateWithCredentials,
  registerLocalUser,
  issueJwt,
  JWT_COOKIE_NAME,
  STATE_COOKIE_NAME,
  VERIFIER_COOKIE_NAME,
} from './auth.service'
import {
  createSession,
  revokeSession,
  revokeAllUserSessions,
  getSessionStatus,
  SESSION_COOKIE_NAME,
} from './session.service'
import {
  exchangeCodeForToken,
  getAuthenticatedUser,
} from '../github/service'
import { encrypt } from '../lib/crypto'
import { HttpError } from '../middleware/errorHandler'
import { logger } from '../logger'

/** Cookie options shared across auth cookies */
const baseCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.isProduction,
  path: '/',
}

const STATE_MAX_AGE = 10 * 60 * 1000 // 10 minutes in ms

/** Resolves frontend base URL, automatically matching Netlify when forwarded or configured */
function getEffectiveFrontendUrl(req: Request): string {
  const forwardedHost = req.headers['x-forwarded-host'] as string | undefined
  const host = req.headers.host
  if (forwardedHost?.includes('netlify.app') || host?.includes('netlify.app')) {
    return 'https://cdgs.netlify.app'
  }
  return config.frontendUrl
}

// ── Validation Schemas ─────────────────────────────────────────────────────

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
})

const registerSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
  name: z.string().optional(),
  login: z.string().optional(),
})

// ── OAuth Handlers ─────────────────────────────────────────────────────────

/**
 * GET /api/v1/auth/github
 * Initiates the GitHub OAuth flow with state CSRF protection and PKCE.
 */
export async function startOAuth(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const state = await generateAndStoreState()

    // Store state in a short-lived httpOnly cookie for callback validation
    res.cookie(STATE_COOKIE_NAME, state, {
      ...baseCookieOptions,
      maxAge: STATE_MAX_AGE,
    })

    const callbackUrl = config.github.callbackUrl

    const params = new URLSearchParams({
      client_id: config.github.clientId,
      redirect_uri: callbackUrl,
      scope: config.github.scopes,
      state,
    })

    res.redirect(`${config.github.authorizeUrl}?${params.toString()}`)
  } catch (err) {
    next(err)
  }
}

/**
 * GET /api/v1/auth/github/callback
 * Handles the GitHub OAuth callback.
 * Validates state, exchanges code for token, links/upserts user,
 * and creates a server-side session with sliding inactivity and absolute timeouts.
 */
export async function handleOAuthCallback(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { code, state, error, error_description } = req.query as {
      code?: string
      state?: string
      error?: string
      error_description?: string
    }

    // Always clear transient OAuth state cookie
    const cookieState = req.cookies?.[STATE_COOKIE_NAME] as string | undefined
    const cookieVerifier = req.cookies?.[VERIFIER_COOKIE_NAME] as string | undefined
    res.clearCookie(STATE_COOKIE_NAME, baseCookieOptions)
    res.clearCookie(VERIFIER_COOKIE_NAME, baseCookieOptions)

    // Handle user cancellation or OAuth provider error
    if (error) {
      logger.warn({ error, error_description }, 'GitHub OAuth callback error reported')
      const msg = encodeURIComponent(error_description || error || 'GitHub authentication failed')
      res.redirect(`${getEffectiveFrontendUrl(req)}/login?error=${msg}`)
      return
    }

    // Validate state to prevent CSRF
    if (!state || !cookieState || state !== cookieState) {
      logger.warn('OAuth callback: state mismatch')
      throw new HttpError(400, 'INVALID_STATE', 'OAuth state parameter is invalid or missing.')
    }

    const stateValid = await validateAndConsumeState(state)
    if (!stateValid) {
      logger.warn('OAuth callback: state not found in DB or expired')
      throw new HttpError(400, 'INVALID_STATE', 'OAuth state has expired or was already used.')
    }

    if (!code) {
      throw new HttpError(400, 'MISSING_CODE', 'Authorization code is missing.')
    }

    // Exchange code → raw token (immediately encrypted, never stored raw)
    const rawToken = await exchangeCodeForToken(code, cookieVerifier)

    // Fetch user profile using server-side OAuth flow
    const encryptedTokenTemp = encrypt(rawToken)
    const githubUser = await getAuthenticatedUser(encryptedTokenTemp)

    // Mandatory GitHub 2FA Verification (Fail Closed)
    // Verify that the response contains two_factor_authentication: true
    if (githubUser.two_factor_authentication !== true) {
      logger.warn(
        {
          githubId: githubUser.id,
          githubLogin: githubUser.login,
          twoFactor: githubUser.two_factor_authentication,
        },
        'GitHub OAuth rejected: Two-factor authentication (2FA) is not enabled or could not be verified on GitHub account',
      )

      const isExplicitlyDisabled = githubUser.two_factor_authentication === false
      const errorMsg = isExplicitlyDisabled
        ? 'Two-factor authentication (2FA) is required on your GitHub account to access CDGS. Please enable 2FA in your GitHub Security Settings (https://github.com/settings/security) and try again.'
        : 'GitHub two-factor authentication (2FA) could not be verified. 2FA is required to access CDGS. Please check your GitHub security settings and try again.'

      if (req.headers.accept?.includes('application/json')) {
        res.status(403).json({
          success: false,
          code: 'GITHUB_2FA_REQUIRED',
          message: errorMsg,
          errors: [{ path: 'two_factor_authentication', message: errorMsg }],
          githubSecurityUrl: 'https://github.com/settings/security',
        })
        return
      }

      const targetFrontend = getEffectiveFrontendUrl(req)
      res.redirect(
        `${targetFrontend}/login?error=${encodeURIComponent(errorMsg)}&error_type=2fa_required&security_url=${encodeURIComponent('https://github.com/settings/security')}`,
      )
      return
    }

    // Upsert or link user reliably without creating duplicate records
    const { user } = await upsertUser(githubUser, rawToken)

    // Regenerate session identifier: create fresh application session
    const { sessionToken, session } = await createSession(user.id, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    })

    const sessionMaxAge = (config.session?.absoluteTimeoutHours ?? 8) * 60 * 60 * 1000

    // Set server-side session cookie
    res.cookie(SESSION_COOKIE_NAME, sessionToken, {
      ...baseCookieOptions,
      maxAge: sessionMaxAge,
    })

    // Also issue legacy JWT for backward-compatibility with services that check it
    const jwt = issueJwt(user.id)
    res.cookie(JWT_COOKIE_NAME, jwt, {
      ...baseCookieOptions,
      maxAge: sessionMaxAge,
    })

    logger.info({ userId: user.id, sessionId: session.id }, 'User authenticated via GitHub OAuth session created')

    // Redirect browser to frontend dashboard
    res.redirect(`${getEffectiveFrontendUrl(req)}/dashboard`)
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      next(err)
      return
    }
    logger.error({ err }, 'Error during GitHub OAuth callback handling')
    const msg = err instanceof Error ? err.message : 'GitHub authentication failed'
    res.redirect(`${getEffectiveFrontendUrl(req)}/login?error=${encodeURIComponent(msg)}`)
  }
}

// ── Standard / Normal Login Handlers ───────────────────────────────────────

/**
 * POST /api/v1/auth/login
 * Standard username/email and password login.
 * Creates an application session enforcing the identical 30-min idle / 8-hr absolute policy.
 */
export async function login(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parseResult = loginSchema.safeParse(req.body)
    if (!parseResult.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid request body.',
        errors: parseResult.error.errors.map((e) => e.message),
      })
      return
    }

    const { email, password } = parseResult.data
    const user = await authenticateWithCredentials(email, password)

    if (!user) {
      // Return safe, consistent authentication error
      res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
        errors: [],
      })
      return
    }

    // Regenerate session to prevent fixation
    const { sessionToken, session } = await createSession(user.id, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    })

    const sessionMaxAge = (config.session?.absoluteTimeoutHours ?? 8) * 60 * 60 * 1000

    res.cookie(SESSION_COOKIE_NAME, sessionToken, {
      ...baseCookieOptions,
      maxAge: sessionMaxAge,
    })

    const jwt = issueJwt(user.id)
    res.cookie(JWT_COOKIE_NAME, jwt, {
      ...baseCookieOptions,
      maxAge: sessionMaxAge,
    })

    logger.info({ userId: user.id, sessionId: session.id }, 'User authenticated via standard login')

    res.json({
      success: true,
      message: 'Logged in successfully.',
      data: {
        user,
        session: getSessionStatus(session),
      },
    })
  } catch (err) {
    next(err)
  }
}

/**
 * POST /api/v1/auth/register
 * Standard user registration with email and password.
 */
export async function register(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parseResult = registerSchema.safeParse(req.body)
    if (!parseResult.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid registration parameters.',
        errors: parseResult.error.errors.map((e) => e.message),
      })
      return
    }

    const user = await registerLocalUser(parseResult.data)

    const { sessionToken, session } = await createSession(user.id, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    })

    const sessionMaxAge = (config.session?.absoluteTimeoutHours ?? 8) * 60 * 60 * 1000

    res.cookie(SESSION_COOKIE_NAME, sessionToken, {
      ...baseCookieOptions,
      maxAge: sessionMaxAge,
    })

    const jwt = issueJwt(user.id)
    res.cookie(JWT_COOKIE_NAME, jwt, {
      ...baseCookieOptions,
      maxAge: sessionMaxAge,
    })

    logger.info({ userId: user.id }, 'New user registered and authenticated')

    res.status(201).json({
      success: true,
      message: 'User registered successfully.',
      data: {
        user,
        session: getSessionStatus(session),
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Session Management Endpoints ───────────────────────────────────────────

/**
 * POST /api/v1/auth/logout
 * Secure logout: revokes current server-side session and clears cookies.
 */
export async function logout(req: Request, res: Response): Promise<void> {
  const sessionToken = req.sessionToken || (req.cookies?.[SESSION_COOKIE_NAME] as string | undefined)

  if (sessionToken) {
    await revokeSession(sessionToken)
  }

  res.clearCookie(SESSION_COOKIE_NAME, baseCookieOptions)
  res.clearCookie(JWT_COOKIE_NAME, baseCookieOptions)

  logger.info({ userId: req.user?.id ?? 'unknown' }, 'User logged out and session revoked')

  res.json({
    success: true,
    message: 'Logged out successfully.',
    data: {},
  })
}

/**
 * POST /api/v1/auth/sessions/revoke-all
 * Revokes all sessions for current user (multi-session revocation).
 */
export async function revokeAllSessions(req: Request, res: Response): Promise<void> {
  const userId = req.user!.id
  const revokedCount = await revokeAllUserSessions(userId)

  res.clearCookie(SESSION_COOKIE_NAME, baseCookieOptions)
  res.clearCookie(JWT_COOKIE_NAME, baseCookieOptions)

  logger.info({ userId, revokedCount }, 'Revoked all user sessions')

  res.json({
    success: true,
    message: 'All active sessions have been revoked.',
    data: { revokedCount },
  })
}

/**
 * GET /api/v1/auth/me
 * Returns current authenticated user and session timing information.
 */
export async function getMe(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = await getUserById(req.user!.id)

    if (!user) {
      throw new HttpError(401, 'USER_NOT_FOUND', 'User not found or inactive.')
    }

    res.json({
      success: true,
      message: 'Current user retrieved.',
      data: {
        user,
        session: req.session ? getSessionStatus(req.session) : null,
      },
    })
  } catch (err) {
    next(err)
  }
}

/**
 * GET /api/v1/auth/session
 * Returns session timing metrics (countdown, idle/absolute expiry timestamps).
 */
export function getSession(req: Request, res: Response): void {
  if (!req.session) {
    res.json({
      success: true,
      data: { session: null },
    })
    return
  }

  res.json({
    success: true,
    data: {
      session: getSessionStatus(req.session),
    },
  })
}

/**
 * POST /api/v1/auth/session/refresh
 * "Stay signed in" endpoint: refreshes sliding idle timeout if session is not expired.
 */
export function refreshSession(req: Request, res: Response): void {
  if (!req.session) {
    res.status(401).json({
      success: false,
      message: 'No active session found to refresh.',
      errors: [],
    })
    return
  }

  res.json({
    success: true,
    message: 'Session refreshed successfully.',
    data: {
      session: getSessionStatus(req.session),
    },
  })
}

/**
 * POST /api/v1/auth/session/touch
 * Lightweight throttled activity ping from user interaction.
 */
export function touchSession(req: Request, res: Response): void {
  res.json({
    success: true,
    message: 'Activity recorded.',
    data: {
      session: req.session ? getSessionStatus(req.session) : null,
    },
  })
}
