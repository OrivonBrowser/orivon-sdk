// run.mjs <program.wasm> [milliseconds]: the program and the display's decoder, each in a Worker of a headless tab.
// Prints what the program printed. CHROMIUM names the browser, FILES a folder the program may read.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild-wasm'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const [, , wasm, limit = '120000', ...programArgs] = process.argv
const bundle = async file => (await build({ entryPoints: [join(here, file)], bundle: true, format: 'esm', write: false, target: 'es2024' })).outputFiles[0].text
const files = {
  '/decoder.js': ['text/javascript', await bundle('decoder-worker.ts')],
  '/program.js': ['text/javascript', await bundle('program-worker.mjs')],
  '/program.wasm': ['application/wasm', readFileSync(wasm)],
  '/': ['text/html', '<p>'],
}
const server = createServer((request, response) => {
  let file = files[request.url]
  const asked = request.url.startsWith('/file/') && process.env.FILES ? join(process.env.FILES, decodeURIComponent(request.url.slice(6))) : undefined
  if (asked?.startsWith(process.env.FILES) && existsSync(asked) && statSync(asked).isFile()) file = ['application/octet-stream', readFileSync(asked)]
  response.writeHead(file ? 200 : 404, { 'content-type': file?.[0] ?? 'text/plain', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' })
  response.end(file?.[1])
}).listen(0)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', `--use-angle=${process.env.ANGLE ?? 'swiftshader'}`] })
const page = await browser.newPage()
page.on('console', m => { if (!m.text().includes('404')) console.error(`console: ${m.text()}`) })
await page.goto(`http://127.0.0.1:${server.address().port}/`)
const result = await page.evaluate(async ([limit, args]) => {
  const bytes = await (await fetch('/program.wasm')).arrayBuffer(), module = await WebAssembly.compile(bytes)
  const memory = new WebAssembly.Memory({ initial: 512, maximum: 65536, shared: true })
  const decoder = new Worker('/decoder.js', { type: 'module' }), program = new Worker('/program.js', { type: 'module' })
  const frames = [], said = []
  return await new Promise(resolve => {
    const t0 = performance.now()
    let printed = ''
    decoder.onmessage = e => { if (e.data.said) said.push(e.data.said); else frames.push(e.data) }
    decoder.onerror = e => resolve({ exit: 'decoder: ' + e.message, out: '', said, frames })
    program.onmessage = e => { if (e.data.ring) decoder.postMessage(e.data.ring); else if (e.data.part !== undefined) printed += e.data.part; else resolve({ ...e.data, out: printed + e.data.out, said, frames, ms: Math.round(performance.now() - t0) }) }
    program.onerror = e => resolve({ exit: 'program: ' + e.message, out: '', said, frames })
    setTimeout(() => resolve({ exit: 'timeout', out: printed, said, frames }), limit)
    program.postMessage({ module, bytes, memory, args })
  })
}, [Number(limit), programArgs])
await browser.close(); server.close()
process.stdout.write(result.out)
for (const s of result.said) console.error(`display: ${s}`)
if (result.frames.length) console.error(`frames ${result.frames.length}, the last ${JSON.stringify(result.frames.at(-1))}`)
console.error(`exit ${result.exit} after ${result.ms} ms`)
process.exit(result.exit === 0 ? 0 : 1)
