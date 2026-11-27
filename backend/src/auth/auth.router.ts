import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import {
  startOAuth,
  handleOAuthCallback,
  login,
  register,
  logout,
  revokeAllSessions,
  getMe,
  getSession,
  refreshSession,
  touchSession,
} from './auth.controller'
import { authenticate } from '../middleware/authenticate'
import { config } from '../config'

export const authRouter = Router()

/** Rate limiter for auth entry endpoints (login, OAuth, register) */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again later.',
    errors: [],
  },
})

// ── OAuth ──────────────────────────────────────────────────────────────────
authRouter.get('/github', authLimiter, startOAuth)
authRouter.get('/github/callback', authLimiter, handleOAuthCallback)

// ── Local / Standard Credentials ───────────────────────────────────────────
authRouter.post('/login', authLimiter, login)
authRouter.post('/register', authLimiter, register)

// ── Session & User Operations (Protected) ──────────────────────────────────
authRouter.get('/me', authenticate, getMe)
authRouter.get('/session', authenticate, getSession)
authRouter.post('/session/refresh', authenticate, refreshSession)
authRouter.post('/session/touch', authenticate, touchSession)
authRouter.post('/logout', authenticate, logout)
authRouter.post('/sessions/revoke-all', authenticate, revokeAllSessions)
