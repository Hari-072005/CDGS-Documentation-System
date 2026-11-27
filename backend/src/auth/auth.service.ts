import { randomBytes, createHash } from 'crypto'
import { sign, verify, type SignOptions } from 'jsonwebtoken'
import { config } from '../config'
import { encrypt } from '../lib/crypto'
import { getSupabaseClient } from '../db/supabaseClient'
import { HttpError } from '../middleware/errorHandler'
import { logger } from '../logger'
import { hashPassword, verifyPassword } from './session.service'
import type { AuthUser, JwtUserPayload } from '../types/express'
import type { GitHubUser } from '../github/service'

const JWT_COOKIE_NAME = 'cdgs_token'
const STATE_COOKIE_NAME = 'cdgs_oauth_state'
const VERIFIER_COOKIE_NAME = 'cdgs_oauth_verifier'

export { JWT_COOKIE_NAME, STATE_COOKIE_NAME, VERIFIER_COOKIE_NAME }

// ── State management (OAuth CSRF & PKCE) ───────────────────────────────────

/**
 * Generates a PKCE code verifier and S256 code challenge.
 */
export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString('base64url')
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
  return { codeVerifier, codeChallenge }
}

/**
 * Generates a cryptographically random state string for OAuth CSRF protection.
 * The state is stored in the DB (oauth_states table) and also in a short-lived
 * httpOnly cookie. Both must match on the callback.
 *
 * @returns 64-char hex state string
 */
export async function generateAndStoreState(): Promise<string> {
  const state = randomBytes(32).toString('hex')
  const supabase = getSupabaseClient()

  const { error } = await supabase
    .from('oauth_states')
    .insert({ state })

  if (error) {
    logger.error({ err: error }, 'Failed to store OAuth state')
    throw new HttpError(500, 'SERVICE_CONFIG_ERROR', 'Service configuration error')
  }

  return state
}

/**
 * Validates and consumes an OAuth state token.
 * Deletes it from the DB after use to prevent replay.
 *
 * @returns true if the state was valid and not expired
 */
export async function validateAndConsumeState(state: string): Promise<boolean> {
  if (!state || state.length !== 64) return false

  const supabase = getSupabaseClient()

  const { data, error } = await supabase
    .from('oauth_states')
    .select('id, expires_at')
    .eq('state', state)
    .single()

  if (error || !data) return false

  // Delete whether valid or expired — single use
  await supabase.from('oauth_states').delete().eq('state', state)

  // Check expiry
  if (new Date(data.expires_at as string) < new Date()) return false

  return true
}

// ── User upsert & account linking ──────────────────────────────────────────

interface UpsertUserResult {
  user: AuthUser
}

/**
 * Creates or updates a user record after successful GitHub OAuth.
 * Identifies existing users reliably by github_id or verified email,
 * linking accounts without creating duplicates.
 * Stores the encrypted GitHub access token. Never logs the raw token.
 *
 * @param githubUser - User data from GitHub API
 * @param rawToken - Raw GitHub access token (encrypted immediately, never stored raw)
 */
export async function upsertUser(
  githubUser: GitHubUser,
  rawToken: string,
): Promise<UpsertUserResult> {
  const encryptedToken = encrypt(rawToken)
  const supabase = getSupabaseClient()

  // 1. Check if user already exists with this github_id
  const { data: existingGithubUser } = await supabase
    .from('users')
    .select('id, github_id, github_login, github_name, github_avatar_url, email')
    .eq('github_id', githubUser.id)
    .maybeSingle()

  if (existingGithubUser) {
    const { data: updated, error: updateError } = await supabase
      .from('users')
      .update({
        github_login: githubUser.login,
        github_name: githubUser.name ?? existingGithubUser.github_name,
        github_avatar_url: githubUser.avatar_url ?? existingGithubUser.github_avatar_url,
        email: githubUser.email ?? existingGithubUser.email,
        github_access_token_enc: encryptedToken,
        is_active: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existingGithubUser.id)
      .select('id, github_id, github_login, github_name, github_avatar_url, email')
      .single()

    if (updateError || !updated) {
      logger.error({ err: updateError }, 'Failed to update existing GitHub user')
      throw new HttpError(500, 'SERVICE_CONFIG_ERROR', 'Service configuration error')
    }

    return {
      user: {
        id: updated.id as string,
        githubId: updated.github_id as number,
        githubLogin: updated.github_login as string,
        githubName: updated.github_name as string | null,
        githubAvatarUrl: updated.github_avatar_url as string | null,
        email: updated.email as string | null,
      },
    }
  }

  // 2. If no user with github_id, check if user exists with matching verified email (account linking)
  if (githubUser.email) {
    const { data: existingEmailUser } = await supabase
      .from('users')
      .select('id, github_id, github_login, github_name, github_avatar_url, email')
      .eq('email', githubUser.email)
      .maybeSingle()

    if (existingEmailUser) {
      const { data: linked, error: linkError } = await supabase
        .from('users')
        .update({
          github_id: githubUser.id,
          github_login: githubUser.login,
          github_name: githubUser.name ?? existingEmailUser.github_name,
          github_avatar_url: githubUser.avatar_url ?? existingEmailUser.github_avatar_url,
          github_access_token_enc: encryptedToken,
          is_active: true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingEmailUser.id)
        .select('id, github_id, github_login, github_name, github_avatar_url, email')
        .single()

      if (!linkError && linked) {
        logger.info({ userId: linked.id, email: githubUser.email }, 'Linked GitHub account to existing user by email')
        return {
          user: {
            id: linked.id as string,
            githubId: linked.github_id as number,
            githubLogin: linked.github_login as string,
            githubName: linked.github_name as string | null,
            githubAvatarUrl: linked.github_avatar_url as string | null,
            email: linked.email as string | null,
          },
        }
      }
    }
  }

  // 3. Create new user
  const { data, error } = await supabase
    .from('users')
    .insert({
      github_id: githubUser.id,
      github_login: githubUser.login,
      github_name: githubUser.name,
      github_avatar_url: githubUser.avatar_url,
      email: githubUser.email,
      is_active: true,
      github_access_token_enc: encryptedToken,
    })
    .select('id, github_id, github_login, github_name, github_avatar_url, email')
    .single()

  if (error || !data) {
    logger.error({ err: error }, 'Failed to insert new GitHub user')
    throw new HttpError(500, 'SERVICE_CONFIG_ERROR', 'Service configuration error')
  }

  const user: AuthUser = {
    id: data.id as string,
    githubId: data.github_id as number,
    githubLogin: data.github_login as string,
    githubName: data.github_name as string | null,
    githubAvatarUrl: data.github_avatar_url as string | null,
    email: data.email as string | null,
  }

  return { user }
}

/**
 * Authenticates a user using email and password (normal login).
 */
export async function authenticateWithCredentials(
  email: string,
  plainPassword: string,
): Promise<AuthUser | null> {
  const supabase = getSupabaseClient()

  const { data, error } = await supabase
    .from('users')
    .select('id, github_id, github_login, github_name, github_avatar_url, email, password_hash, is_active')
    .eq('email', email.toLowerCase().trim())
    .maybeSingle()

  if (error) {
    logger.error({ err: error }, 'Database query error during credentials authentication')
    if (error.code === '42703' || error.message?.includes('password_hash')) {
      throw new HttpError(
        500,
        'DB_MIGRATION_REQUIRED',
        "Database migration missing: Column 'password_hash' not found on table 'users'. Please execute db/migrations/009_auth_sessions.sql in your Supabase SQL Editor.",
      )
    }
    return null
  }
  if (!data) return null
  if (!data.is_active || !data.password_hash) return null

  const isValid = verifyPassword(plainPassword, data.password_hash as string)
  if (!isValid) return null

  return {
    id: data.id as string,
    githubId: data.github_id as number | null,
    githubLogin: data.github_login as string,
    githubName: data.github_name as string | null,
    githubAvatarUrl: data.github_avatar_url as string | null,
    email: data.email as string | null,
  }
}

/**
 * Registers a new local user with email, password, and display name.
 */
export async function registerLocalUser(data: {
  email: string
  password: string
  name?: string
  login?: string
}): Promise<AuthUser> {
  const supabase = getSupabaseClient()
  const normalizedEmail = data.email.toLowerCase().trim()

  // Check if user already exists
  const { data: existing } = await supabase
    .from('users')
    .select('id')
    .eq('email', normalizedEmail)
    .maybeSingle()

  if (existing) {
    throw new HttpError(409, 'USER_EXISTS', 'A user with this email address already exists.')
  }

  const passwordHash = hashPassword(data.password)
  const defaultLogin = data.login || normalizedEmail.split('@')[0] || `user_${randomBytes(4).toString('hex')}`

  const { data: created, error } = await supabase
    .from('users')
    .insert({
      email: normalizedEmail,
      password_hash: passwordHash,
      github_login: defaultLogin,
      github_name: data.name ?? defaultLogin,
      is_active: true,
    })
    .select('id, github_id, github_login, github_name, github_avatar_url, email')
    .single()

  if (error || !created) {
    logger.error({ err: error }, 'Failed to register local user')
    if (error && (error.code === '42703' || error.message?.includes('password_hash'))) {
      throw new HttpError(
        500,
        'DB_MIGRATION_REQUIRED',
        "Database migration missing: Column 'password_hash' not found on table 'users'. Please execute db/migrations/009_auth_sessions.sql in your Supabase SQL Editor.",
      )
    }
    throw new HttpError(500, 'REGISTRATION_ERROR', 'Failed to register user.')
  }

  return {
    id: created.id as string,
    githubId: created.github_id as number | null,
    githubLogin: created.github_login as string,
    githubName: created.github_name as string | null,
    githubAvatarUrl: created.github_avatar_url as string | null,
    email: created.email as string | null,
  }
}

/**
 * Fetches a user by ID (used in authentication and session validation).
 */
export async function getUserById(id: string): Promise<AuthUser | null> {
  const supabase = getSupabaseClient()

  const { data, error } = await supabase
    .from('users')
    .select('id, github_id, github_login, github_name, github_avatar_url, email, is_active')
    .eq('id', id)
    .single()

  if (error || !data) return null
  if (!(data.is_active as boolean)) return null

  return {
    id: data.id as string,
    githubId: data.github_id as number | null,
    githubLogin: data.github_login as string,
    githubName: data.github_name as string | null,
    githubAvatarUrl: data.github_avatar_url as string | null,
    email: data.email as string | null,
  }
}

/**
 * Retrieves the encrypted GitHub token for a user.
 * Only `github/service.ts` should call this to decrypt it.
 */
export async function getEncryptedTokenForUser(userId: string): Promise<string | null> {
  const supabase = getSupabaseClient()

  const { data, error } = await supabase
    .from('users')
    .select('github_access_token_enc')
    .eq('id', userId)
    .single()

  if (error || !data) return null
  return data.github_access_token_enc as string | null
}

// ── JWT (Backward compatibility for existing test suites & service tokens) ──

/**
 * Issues a signed JWT for the given user ID.
 *
 * @returns Signed JWT string
 */
export function issueJwt(userId: string): string {
  const options: SignOptions = {
    subject: userId,
    expiresIn: config.auth.jwtExpiresIn as SignOptions['expiresIn'],
    issuer: 'cdgs',
  }
  return sign({}, config.auth.jwtSecret, options)
}

/**
 * Verifies and decodes a JWT.
 *
 * @returns Decoded payload with `sub`
 * @throws `JsonWebTokenError` | `TokenExpiredError` if invalid
 */
export function verifyJwt(token: string): JwtUserPayload {
  return verify(token, config.auth.jwtSecret, {
    issuer: 'cdgs',
  }) as JwtUserPayload
}
