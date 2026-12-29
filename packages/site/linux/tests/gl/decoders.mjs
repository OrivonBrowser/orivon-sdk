// node tests/gl/decoders.mjs: the cases of decoders-worker.ts in a Worker of a headless tab, over the decoder Workers
// the display makes. CHROMIUM names the browser.
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild-wasm'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const bundle = async file => (await build({ entryPoints: [join(here, file)], bundle: true, format: 'esm', write: false, target: 'es2024' })).outputFiles[0].text
const files = { '/worker.js': await bundle('decoders-worker.ts'), '/gpu-worker.js': await bundle('../../src/display/decoder/worker.ts') }
const server = createServer((request, response) => {
  const script = files[request.url]
  response.writeHead(script !== undefined || request.url === '/' ? 200 : 404, { 'content-type': script !== undefined ? 'text/javascript' : 'text/html', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' })
  response.end(script ?? '<canvas></canvas>')
}).listen(0)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
const page = await browser.newPage()
page.on('console', m => { if (!m.text().includes('404')) console.log(`  console: ${m.text()}`) })
await page.goto(`http://127.0.0.1:${server.address().port}/`)
const results = await page.evaluate(async () => await new Promise(resolve => {
  const worker = new Worker('/worker.js', { type: 'module' }), canvas = document.querySelector('canvas').transferControlToOffscreen(), all = []
  const over = why => { all.push({ name: why, ok: false }); resolve(all) }
  worker.onmessage = e => { if (e.data === 'done') resolve(all); else all.push(e.data) }
  worker.onerror = e => over(`the Worker: ${e.message}`)
  setTimeout(() => over('the cases did not end in two minutes'), 120000)
  worker.postMessage(canvas, [canvas])
}))
await browser.close(); server.close()
for (const r of results) console.log(r.note ?? `${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.ok ? '' : `: ${r.seen}, not ${r.expected}`}`)
process.exit(results.every(r => r.note !== undefined || r.ok) ? 0 : 1)
