import axios from 'axios'
import { config } from '../config'
import { decrypt } from '../lib/crypto'
import { logger } from '../logger'

/** GitHub user shape returned by GET /user */
export interface GitHubUser {
  id: number
  login: string
  name: string | null
  avatar_url: string
  email: string | null
  two_factor_authentication?: boolean
}

/** GitHub repository shape returned by GET /user/repos and GET /repos/:owner/:repo */
export interface GitHubRepo {
  id: number
  name: string
  full_name: string
  owner: { login: string }
  private: boolean
  description: string | null
  language: string | null
  default_branch: string
  clone_url: string
  html_url: string
}

/** Token exchange response from GitHub */
interface TokenResponse {
  access_token: string
  scope: string
  token_type: string
}

/**
 * Creates an Axios instance authenticated with a decrypted GitHub token.
 * This is the ONLY place tokens are decrypted.
 *
 * @param encryptedToken - The AES-256-GCM encrypted token from the DB
 * @internal
 */
function createGitHubClient(encryptedToken: string): ReturnType<typeof axios.create> {
  const token = decrypt(encryptedToken)

  return axios.create({
    baseURL: config.github.apiBase,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    timeout: 10_000,
  })
}

/**
 * Exchanges a GitHub OAuth authorization code for an access token.
 *
 * @param code - The code received in the OAuth callback query param
 * @returns The raw GitHub access token (will be encrypted before storing)
 * @throws On network failure or GitHub error response
 */
export async function exchangeCodeForToken(
  code: string,
  codeVerifier?: string,
): Promise<string> {
  const redirectUri = `${config.isProduction ? 'https' : 'http'}://localhost:${config.port}/api/v1/auth/github/callback`

  const payload: Record<string, string> = {
    client_id: config.github.clientId,
    client_secret: config.github.clientSecret,
    code,
    redirect_uri: redirectUri,
  }

  if (codeVerifier) {
    payload.code_verifier = codeVerifier
  }

  try {
    const response = await axios.post<TokenResponse & { error?: string; error_description?: string }>(
      config.github.tokenUrl,
      payload,
      {
        headers: { Accept: 'application/json' },
        timeout: 10_000,
      },
    )

    const { access_token, error, error_description } = response.data

    if (error || !access_token) {
      logger.warn({ error, error_description }, 'GitHub token exchange returned error')
      throw new Error(error_description || error || 'GitHub token exchange failed — no access_token in response')
    }

    return access_token
  } catch (err: unknown) {
    if (axios.isAxiosError(err)) {
      const errorData = err.response?.data
      logger.error({ status: err.response?.status, data: errorData }, 'GitHub OAuth token exchange HTTP error')
      const msg = errorData?.error_description || errorData?.error || err.message
      throw new Error(`GitHub token exchange failed: ${msg}`)
    }
    throw err
  }
}

/**
 * Fetches the authenticated GitHub user's profile.
 *
 * @param encryptedToken - Encrypted GitHub access token from the DB
 * @returns GitHub user profile
 */
export async function getAuthenticatedUser(
  encryptedToken: string,
): Promise<GitHubUser> {
  const client = createGitHubClient(encryptedToken)
  const { data } = await client.get<GitHubUser>('/user')
  return data
}

/**
 * Lists all repositories accessible to the authenticated user.
 * Fetches up to 100 repos per page (max allowed by GitHub).
 *
 * @param encryptedToken - Encrypted GitHub access token from the DB
 * @returns Array of GitHub repositories
 */
export async function listUserRepositories(
  encryptedToken: string,
): Promise<GitHubRepo[]> {
  const client = createGitHubClient(encryptedToken)
  const { data } = await client.get<GitHubRepo[]>('/user/repos', {
    params: { per_page: 100, sort: 'updated', affiliation: 'owner,collaborator' },
  })
  return data
}

/**
 * Fetches a single repository by owner and name.
 * Used to verify the user can access a repo before import.
 *
 * @param encryptedToken - Encrypted GitHub access token from the DB
 * @param owner - Repository owner (GitHub login)
 * @param repo - Repository name
 * @returns The repository, or null if not found / not accessible
 */
export async function getRepository(
  encryptedToken: string,
  owner: string,
  repo: string,
): Promise<GitHubRepo | null> {
  try {
    const client = createGitHubClient(encryptedToken)
    const { data } = await client.get<GitHubRepo>(`/repos/${owner}/${repo}`)
    return data
  } catch (err: unknown) {
    if (axios.isAxiosError(err) && (err.response?.status === 404 || err.response?.status === 403)) {
      return null
    }
    throw err
  }
}

/**
 * Refreshes repository metadata from GitHub (name, description, language, etc.).
 *
 * @param encryptedToken - Encrypted GitHub access token from the DB
 * @param owner - Repository owner
 * @param repo - Repository name
 * @returns Updated repository data, or null if no longer accessible
 */
export async function refreshRepositoryMetadata(
  encryptedToken: string,
  owner: string,
  repo: string,
): Promise<GitHubRepo | null> {
  return getRepository(encryptedToken, owner, repo)
}

/** Interface for git tree item */
export interface GitHubTreeItem {
  path: string
  mode: string
  type: 'blob' | 'tree'
  sha: string
  size?: number
}

/** Interface for GitHub commit item */
export interface GitHubCommitItem {
  sha: string
  commit: {
    message: string
    author: {
      name: string
      date: string
    }
  }
  author: {
    login: string
    avatar_url: string
  } | null
  html_url: string
}

/**
 * Fetches repository language breakdown (bytes per language).
 */
export async function getRepositoryLanguages(
  encryptedToken: string,
  owner: string,
  repo: string,
): Promise<Record<string, number>> {
  const client = createGitHubClient(encryptedToken)
  const { data } = await client.get<Record<string, number>>(`/repos/${owner}/${repo}/languages`)
  return data
}

/**
 * Fetches recent repository commits.
 */
export async function getRepositoryCommits(
  encryptedToken: string,
  owner: string,
  repo: string,
  branch: string = 'main',
  limit: number = 15,
): Promise<GitHubCommitItem[]> {
  try {
    const client = createGitHubClient(encryptedToken)
    const { data } = await client.get<GitHubCommitItem[]>(`/repos/${owner}/${repo}/commits`, {
      params: { sha: branch, per_page: limit },
    })
    return data
  } catch (err: unknown) {
    if (axios.isAxiosError(err) && (err.response?.status === 404 || err.response?.status === 409)) {
      return []
    }
    throw err
  }
}

/**
 * Fetches full repository git file & folder tree.
 */
export async function getRepositoryTree(
  encryptedToken: string,
  owner: string,
  repo: string,
  branch: string = 'main',
): Promise<GitHubTreeItem[]> {
  try {
    const client = createGitHubClient(encryptedToken)
    const { data } = await client.get<{ tree: GitHubTreeItem[]; truncated: boolean }>(
      `/repos/${owner}/${repo}/git/trees/${branch}`,
      { params: { recursive: 1 } },
    )
    return data.tree ?? []
  } catch (err: unknown) {
    if (axios.isAxiosError(err) && (err.response?.status === 404 || err.response?.status === 409)) {
      return []
    }
    throw err
  }
}

export interface GitHubFileContent {
  path: string
  name: string
  size: number
  sha: string
  content: string
  html_url: string
}

/**
 * Fetches raw file content from GitHub repository.
 */
export async function getFileContent(
  encryptedToken: string,
  owner: string,
  repo: string,
  filePath: string,
  branch: string = 'main',
): Promise<GitHubFileContent | null> {
  try {
    const client = createGitHubClient(encryptedToken)
    const { data } = await client.get<{
      path: string
      name: string
      size: number
      sha: string
      content?: string
      encoding?: string
      html_url: string
    }>(`/repos/${owner}/${repo}/contents/${filePath}`, {
      params: { ref: branch },
    })

    let rawContent = ''
    if (data.content) {
      rawContent = Buffer.from(data.content, 'base64').toString('utf8')
    }

    return {
      path: data.path,
      name: data.name,
      size: data.size,
      sha: data.sha,
      content: rawContent,
      html_url: data.html_url,
    }
  } catch (err: unknown) {
    if (axios.isAxiosError(err) && (err.response?.status === 404 || err.response?.status === 403)) {
      return null
    }
    throw err
  }
}


