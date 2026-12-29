// A page with a Worker, served cross-origin isolated so that the Worker may share a WebAssembly memory.
import { createServer } from 'node:http'
import { build } from 'esbuild-wasm'
import { chromium, type Browser, type Page } from 'playwright'

export interface Harness { page: Page, close: () => Promise<void> }

const PAGE = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#000}</style><canvas id="screen"></canvas><script type="module">
  const worker = new Worker('/worker.js', { type: 'module' })
  const waiting = new Map(); let next = 0
  worker.onmessage = (event) => { const done = waiting.get(event.data.id); waiting.delete(event.data.id); done(event.data) }
  window.ask = (request, transfer = []) => new Promise((done) => { const id = next++; waiting.set(id, done); worker.postMessage({ id, ...request }, transfer) })
  worker.onerror = (event) => { window.workerError = event.message }
  window.ready = true
</script>`

/** Bundles `entry` as the Worker and opens the page in headless Chromium. */
export async function open (entry: string): Promise<Harness> {
  const bundle = await build({ entryPoints: [entry], bundle: true, format: 'esm', write: false, target: 'es2024' })
  const code = bundle.outputFiles[0]?.text ?? ''
  const server = createServer((request, response) => {
    const script = request.url === '/worker.js'
    response.writeHead(200, {
      'content-type': script ? 'text/javascript' : 'text/html; charset=utf-8',
      'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp'
    })
    response.end(script ? code : PAGE)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  // CHROMIUM names another build than Playwright's own; a machine without a graphics card draws WebGL with SwiftShader.
  const args = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']
  const browser: Browser = await chromium.launch({ args, ...(process.env['CHROMIUM'] ? { executablePath: process.env['CHROMIUM'] } : {}) })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('console', (message) => console.log('[page]', message.text()))
  page.on('pageerror', (error) => console.log('[page error]', error.message))
  await page.goto(`http://127.0.0.1:${port}/`)
  await page.waitForFunction('window.ready === true')
  return { page, close: async () => { await browser.close(); server.close() } }
}
