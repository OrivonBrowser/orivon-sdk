// node tests/gl/tab-cases.mjs: the cases of tab-cases.ts in a Worker of a headless tab. CHROMIUM names the browser.
// ANGLE=gl-egl: on this computer's graphics card, still with no window.
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild-wasm'
import { chromium } from 'playwright'

const file = join(dirname(fileURLToPath(import.meta.url)), 'tab-cases.ts')
const js = (await build({ entryPoints: [file], bundle: true, format: 'esm', write: false, target: 'es2024' })).outputFiles[0].text
const server = createServer((request, response) => {
  const script = request.url === '/worker.js'
  response.writeHead(script || request.url === '/' ? 200 : 404, { 'content-type': script ? 'text/javascript' : 'text/html', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' })
  response.end(script ? js : '<canvas></canvas>')
}).listen(0)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--mute-audio', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', `--use-angle=${process.env.ANGLE ?? 'swiftshader'}`] })
const page = await browser.newPage()
await page.goto(`http://127.0.0.1:${server.address().port}/`)
const results = await page.evaluate(async () => await new Promise(resolve => {
  const worker = new Worker('/worker.js', { type: 'module' }), canvas = document.querySelector('canvas').transferControlToOffscreen(), all = []
  const over = why => { all.push({ name: why, ok: false }); resolve(all) }
  worker.onmessage = e => { if (e.data === 'done') resolve(all); else all.push(e.data) }
  worker.onerror = e => over(`the Worker: ${e.message}`)
  setTimeout(() => over('the cases did not end in a minute'), 60000)
  worker.postMessage(canvas, [canvas])
}))
await browser.close(); server.close()
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.ok ? '' : `: ${r.seen}, not ${r.expected}`}`)
process.exit(results.every(r => r.ok) ? 0 : 1)
