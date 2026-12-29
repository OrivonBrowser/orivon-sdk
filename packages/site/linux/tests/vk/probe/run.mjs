// node tests/vk/probe/run.mjs: what the probe of a card costs a program's first call, in Chromium: on a first
// visit and on a later one, with the frame tried in the composing context and in one of the decoder's own.
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild-wasm'
import { chromium } from 'playwright'

const bundle = async name => (await build({ entryPoints: [fileURLToPath(new URL(name, import.meta.url))], bundle: true, format: 'esm', write: false })).outputFiles[0].contents
const files = { '/display.js': await bundle('display.ts'), '/decoder.js': await bundle('decoder.ts') }
const server = createServer((req, res) => {
  const body = files[(req.url ?? '/').split('?')[0]]
  res.writeHead(200, { 'content-type': body ? 'text/javascript' : 'text/html', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' })
  res.end(body ?? '<!doctype html>')
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const executablePath = process.env.CHROMIUM ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage()
await page.goto(`http://127.0.0.1:${server.address().port}/`)

const visit = (query, first) => page.evaluate(async ([q, forget]) => {
  if (forget) await new Promise(done => { const r = indexedDB.deleteDatabase('orivon-vk-cards'); r.onsuccess = r.onerror = done })
  return await new Promise((resolve, reject) => {
    const worker = new Worker('/display.js' + q, { type: 'module' })
    worker.onmessage = ({ data }) => { worker.terminate(); resolve(data) }
    worker.onerror = e => reject(new Error(e.message))
    worker.postMessage('go')
  })
}, [query, first])

const ROUNDS = 12
let failed = false
for (const [name, query, first] of [['first visit, composing context', '', true], ['later visit, kept', '', false], ['first visit, a context of its own', '?own', true]]) {
  const got = []
  if (!first) await visit(query, true)
  for (let i = 0; i <= ROUNDS; i++) got.push(await visit(query, first))
  const times = got.slice(1).map(g => g.ms).sort((a, b) => a - b)
  const bad = got.find(g => g.status !== 0 || g.devices !== 1 || g.said.length > 0)
  failed ||= bad !== undefined
  console.log(`${name}: median ${times[times.length >> 1].toFixed(1)} ms from the program's first word to the answer (${times[0].toFixed(1)} to ${times.at(-1).toFixed(1)})${bad ? ` FAIL ${JSON.stringify(bad)}` : ''}`)
}
await browser.close()
server.close()
process.exit(failed ? 1 : 0)
