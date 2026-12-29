// A headless Chromium with a page of one folder's files, served with the two isolation headers shared memory needs.
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' }
const HEADERS = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin' }
// SwiftShader draws WebGL and WebGPU where there is no graphics card. ANGLE picks what draws WebGL (`gl-egl`: the card).
const FLAGS = [`--use-angle=${process.env.ANGLE ?? 'swiftshader'}`, '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader',
  '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--force-color-profile=srgb']

/** `files`: a Map of a path without its first slash to a file on this computer, or to { body, type }. Nothing else is served. */
export async function serve (files) {
  const server = createServer((request, response) => {
    let path = ''
    try { path = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname.slice(1)) } catch {}
    const found = files.get(path === '' ? 'index.html' : path)
    if (found === undefined) { response.writeHead(404, HEADERS); response.end(); return }
    if (typeof found !== 'string') { response.writeHead(200, { ...HEADERS, 'Content-Type': found.type }); response.end(found.body); return }
    response.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[extname(found)] ?? 'application/octet-stream', 'Content-Length': statSync(found).size })
    createReadStream(found).pipe(response)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close() } }
}

/** The first Playwright found whose Chromium is on this computer. */
export function playwright () {
  const require = createRequire(import.meta.url)
  const names = process.env.PLAYWRIGHT === undefined ? ['playwright', '/opt/node22/lib/node_modules/playwright'] : [process.env.PLAYWRIGHT]
  const found = []
  for (const name of names) { try { found.push(require(name)) } catch {} }
  if (found.length === 0) throw new Error('no playwright: install it, or set PLAYWRIGHT to its folder')
  return found.find((each) => process.env.CHROMIUM !== undefined || existsSync(each.chromium.executablePath())) ?? found[0]
}

export async function launch (flags = [], headed = false) {
  const { chromium } = playwright()
  return await chromium.launch({ channel: 'chromium', headless: !headed, args: [...FLAGS, ...flags], ...(process.env.CHROMIUM === undefined ? {} : { executablePath: process.env.CHROMIUM }) })
}

/**
 * A headed Chromium on the display `DISPLAY`, started as a person's browser is, so that a tab another is in front of is
 * hidden: Playwright's own launch and its contexts keep every page looking focused. `newContext` is its one context.
 */
export async function launchSeen () {
  const { chromium } = playwright()
  const profile = mkdtempSync(join(tmpdir(), 'seen-'))
  const child = spawn(process.env.CHROMIUM ?? chromium.executablePath(), [...FLAGS, `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const endpoint = await new Promise((resolve, reject) => {
    let said = ''
    child.stderr.on('data', (data) => { said += data; const found = /DevTools listening on (ws:\S+)/.exec(said); if (found) resolve(found[1]); else said = said.slice(-4000) })
    child.on('exit', () => { reject(new Error(`Chromium ended: ${said.slice(-500)}`)) })
  })
  const browser = await chromium.connectOverCDP(endpoint, { noDefaults: true })
  return {
    async newContext () { return browser.contexts()[0] },
    async close () {
      await browser.close().catch(() => {})
      child.kill()
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
    }
  }
}
