const { join } = require('path')

/**
 * @type {import("puppeteer").Configuration}
 */
module.exports = {
  // Sets cache location for Puppeteer directly inside the backend app folder
  // so it persists between build and runtime on Render
  cacheDirectory: join(__dirname, 'backend', '.cache', 'puppeteer'),
}
