// @ts-check
// Opens a built and served site in Chromium, asks the program host which files the start reads, and writes them, in the
// order they were read, to orivon-files-ahead.txt. The next build lists them to be fetched ahead. Playwright is the
// project's own.
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { LinuxError } from './errors.js'
import { ownFiles } from './record-page.js'

const LINE = 'orivon-file-opened '
/** No new file for this long ends the run. */
const QUIET_MS = 5000
const APP = '/orivon/app/'

async function chromiumOf (/** @type {string} */ dir) {
  try {
    const at = createRequire(join(dir, 'package.json')).resolve('playwright')
    return (await import(pathToFileURL(at).href)).default.chromium
  } catch (error) {
    throw new LinuxError('recording needs playwright: npm i -D playwright && npx playwright install chromium', { cause: error })
  }
}

/** @param {string} address @param {number} seconds */
export async function record (address, seconds, out = join(process.cwd(), 'orivon-files-ahead.txt')) {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new LinuxError('the time to record is a number of seconds above 0')
  const chromium = await chromiumOf(process.cwd())
  const url = new URL(address)
  url.searchParams.set('orivon-files-log', '')
  const browser = await chromium.launch()
  /** @type {string[]} */
  const seen = []
  /** @type {string[]} */
  const errors = []
  try {
    const page = await browser.newPage()
    await page.addInitScript(ownFiles)
    // The page a visitor is shown holds the site until the person allows it, and nobody is here to.
    await page.route('**/orivon-gate/*.js', async (/** @type {any} */ route) => { await route.fulfill({ contentType: 'text/javascript', body: '' }) })
    let last = Date.now()
    page.on('console', (/** @type {any} */ message) => {
      const text = message.text()
      if (!text.startsWith(LINE)) { if (message.type() === 'error') errors.push(text); return }
      seen.push(`${APP}${text.slice(LINE.length)}`)
      last = Date.now()
    })
    const end = Date.now() + seconds * 1000
    await page.goto(url.href)
    while (Date.now() < end && (seen.length === 0 || Date.now() - last < QUIET_MS)) await page.waitForTimeout(250)
  } finally {
    await browser.close()
  }
  if (seen.length === 0) throw new LinuxError(`the program read no file in ${seconds} seconds, so nothing was written${errors.length === 0 ? '' : `. The page said:\n${errors.slice(0, 5).join('\n')}`}`)
  writeFileSync(out, seen.map((line) => `${line}\n`).join(''))
  return { file: out, count: seen.length }
}
