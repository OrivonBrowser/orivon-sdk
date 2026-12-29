// The files of a program in a real tab, against a server that counts its requests and fails one twice: what is asked of
// the site, what a second visit asks, and what a program sees of a file that could not be read. Set SHIM to a checkout of
// orivon-shim. `node tests/lazy/run.mjs`
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'
import { launch } from '../run/lib/browser.mjs'
import { FILE_TIME, served } from '../../serve/files.js'

const here = fileURLToPath(new URL('.', import.meta.url))
const shim = process.env.SHIM
if (shim === undefined) throw new Error('set SHIM to a checkout of orivon-shim')
const require = createRequire(join(shim, 'package.json'))
const esbuild = require('esbuild-wasm')
const { orivonShimPlugin } = await import(join(shim, 'src/shim/bundler/index.js'))

const built = JSON.parse(readFileSync(join(shim, 'src/shim/wasix/tests/fixtures/later-files.generated.json'), 'utf8'))
const program = inflateRawSync(Buffer.from(built.exceptions, 'base64'))
const bytes = {
  small: Buffer.from('a small file of the site'),
  big: Buffer.from(Array.from({ length: 12_000_000 }, (_, at) => 97 + (at % 26))),
  'sub/run': Buffer.from('#!/bin/sh\n'),
  bad: Buffer.from('good')
}
const assets = new Map()
const files = []
for (const [name, content] of Object.entries(bytes)) {
  const each = served(`/orivon/app/later/${name}`, content, '/')
  files.push(each.entry)
  for (const [path, part] of each.assets) assets.set(path, part)
}
const bad = `data/${createHash('sha256').update(bytes.bad).digest('hex')}`

const bundled = await esbuild.build({
  entryPoints: [join(here, 'page.ts')], bundle: true, format: 'esm', platform: 'browser', target: 'es2022', write: false, logLevel: 'error',
  alias: { '#memory-fs': join(shim, 'scripts/wasix-tab/memory-fs.ts'), '#shim-globals': join(shim, 'src/shim/globals.ts') }, plugins: [orivonShimPlugin()]
})
assets.set('page.js', Buffer.from(bundled.outputFiles[0].text))
assets.set('index.html', Buffer.from('<!doctype html><link rel="icon" href="data:,"><script type="module" src="/page.js"></script>'))
assets.set('later.wasm', program)
assets.set('app.json', Buffer.from(JSON.stringify({ sha256: createHash('sha256').update(program).digest('hex'), files })))

const asked = []
let failures = 2
const TYPES = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm', json: 'application/json' }
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://x').pathname.slice(1) || 'index.html'
  asked.push(path)
  const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Type': TYPES[path.split('.').pop()] ?? 'application/octet-stream' }
  if (path === bad && failures > 0) { failures--; response.writeHead(503, headers); response.end(); return }
  const body = assets.get(path)
  if (body === undefined) { response.writeHead(404, headers); response.end(); return }
  // No caching header at all: the names are the sums, and the shim asks the cache first.
  response.writeHead(200, { ...headers, 'Content-Length': body.length })
  response.end(body)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const url = `http://127.0.0.1:${server.address().port}/`

const big = bytes.big
const expected = [
  '.: bad big small sub', 'sub: run',
  `stat small: file 24 mtime ${FILE_TIME / 1000} mode 644`, `stat big: file 12000000 mtime ${FILE_TIME / 1000} mode 644`,
  'stat sub: folder 0 mtime 0 mode 0', `stat sub/run: file 10 mtime ${FILE_TIME / 1000} mode 555`, 'stat none: No such file or directory',
  'write: Permission denied', 'read small at 0: a small fi (10)', 'read small at 4: all f (5)', 'map small: a small file of the ',
  `read big at 999996: ${big.subarray(999996, 1000004)} (8)`, `read big at 2999990: ${big.subarray(2999990, 3000030)} (40)`
]

const browser = await launch()
try {
  const context = await browser.newContext()
  const visit = async () => {
    const page = await context.newPage()
    const warned = []
    page.on('console', (message) => { if (message.type() === 'warning') warned.push(message.text()) })
    const before = asked.length
    await page.goto(url)
    await page.waitForFunction(() => globalThis.harness !== undefined)
    await page.evaluate(() => globalThis.harness.start())
    await page.waitForFunction(() => globalThis.harness.said.exit !== null || globalThis.harness.said.error !== '', null, { timeout: 60_000 })
    const said = await page.evaluate(() => globalThis.harness.said)
    await page.close()
    return { said, asked: asked.slice(before), warned }
  }
  const first = await visit()
  assert.equal(first.said.error, '')
  assert.deepEqual(first.said.output.split('\n'), [...expected, 'read bad at 0: EIO', 'read bad at 0: good (4)', 'read sub/run at 0: #!/bin/sh (9)', ''])
  assert.equal(first.said.exit, 0)
  const data = first.asked.filter((path) => path.startsWith('data/'))
  const count = (path) => data.filter((each) => each === path).length
  const pieces = files.find((file) => file.path.endsWith('/big')).pieces.parts.map((part) => part.url.slice(1))
  assert.equal(pieces.length, 3)
  assert.deepEqual(pieces.map(count), [1, 0, 0], 'the reads meet the first piece alone')
  assert.equal(count(bad), 3, 'the two tries of the first open, and the one of the second')
  assert.equal(data.length, 1 + 1 + 3 + 1, data.join(' '))
  assert.equal(first.warned.filter((line) => line.includes(bad)).length, 1, first.warned.join('\n'))

  const second = await visit()
  assert.deepEqual(second.said.output.split('\n'), [...expected, 'read bad at 0: good (4)', 'read bad at 0: good (4)', 'read sub/run at 0: #!/bin/sh (9)', ''])
  const again = second.asked.filter((path) => path.startsWith('data/') || path === 'later.wasm')
  assert.deepEqual(again, [], 'a second visit asks the site for no file and no program')
  console.log(`first visit: ${data.length} requests for files (${first.asked.length} in all); second: 0 for files (${second.asked.length} in all: ${second.asked.join(' ')})`)
  console.log('PASS')
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
}
