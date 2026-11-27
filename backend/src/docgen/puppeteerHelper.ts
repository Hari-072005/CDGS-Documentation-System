import fs from 'fs'
import path from 'path'
import puppeteer from 'puppeteer'
import { logger } from '../logger'

/**
 * Recursively searches a directory for a chrome executable up to maxDepth.
 */
function searchForBinary(dir: string, depth = 0): string | null {
  if (depth > 12 || !fs.existsSync(dir)) return null
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isFile()) {
        const name = entry.name.toLowerCase()
        if (name === 'chrome' || name === 'chrome.exe' || name === 'chromium') {
          return fullPath
        }
      } else if (entry.isDirectory()) {
        const found = searchForBinary(fullPath, depth + 1)
        if (found) return found
      }
    }
  } catch {
    // Ignore read permission errors
  }
  return null
}

/**
 * Searches system paths, custom cache dirs, and Puppeteer cache locations
 * to find an installed Chrome/Chromium binary.
 */
export async function findChromeExecutable(): Promise<string | undefined> {
  if (process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    logger.info({ path: process.env.PUPPETEER_EXECUTABLE_PATH }, 'Using PUPPETEER_EXECUTABLE_PATH environment variable')
    return process.env.PUPPETEER_EXECUTABLE_PATH
  }

  // 1. Try Puppeteer's native async resolver first
  try {
    const nativePath = await puppeteer.executablePath()
    if (nativePath && fs.existsSync(nativePath)) {
      logger.info({ path: nativePath }, 'Found Chrome via puppeteer.executablePath()')
      return nativePath
    }
  } catch {
    // Fallback to filesystem search
  }

  // 2. Check known Linux system paths
  const systemPaths = [
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/snap/bin/chromium',
  ]
  for (const sp of systemPaths) {
    if (fs.existsSync(sp)) {
      logger.info({ path: sp }, 'Found system Chrome/Chromium executable')
      return sp
    }
  }

  // 3. Check known cache root paths recursively (up to depth 12)
  const searchRoots = [
    process.env.PUPPETEER_CACHE_DIR,
    path.resolve(process.cwd(), '.cache/puppeteer'),
    path.resolve(process.cwd(), 'backend/.cache/puppeteer'),
    path.resolve(__dirname, '../../../.cache/puppeteer'),
    path.resolve(__dirname, '../../.cache/puppeteer'),
    path.resolve(__dirname, '../.cache/puppeteer'),
    '/opt/render/project/src/backend/.cache/puppeteer',
    '/opt/render/project/src/.cache/puppeteer',
    '/opt/render/.cache/puppeteer',
  ].filter(Boolean) as string[]

  for (const root of searchRoots) {
    const found = searchForBinary(root)
    if (found) {
      logger.info({ foundPath: found, searchedRoot: root }, 'Found Chrome executable in cache directory')
      return found
    }
  }

  return undefined
}

/**
 * Produces launch arguments tailored for headless Linux container environments like Render.
 */
export async function getPuppeteerLaunchArgs(customExecutable?: string) {
  const executablePath = customExecutable || (await findChromeExecutable())
  return {
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-software-rasterizer',
      '--no-first-run',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-default-apps',
      '--disable-sync',
      '--disable-translate',
      '--mute-audio',
      '--renderer-process-limit=1',
      '--js-flags=--max-old-space-size=128',
    ],
  }
}

