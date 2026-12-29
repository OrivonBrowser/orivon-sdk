// torrent.mjs <qbittorrent.wasm> <its share folder> <out folder> [--no-net | --dht]: two pages, each a qBittorrent with its window,
// and a torrent of 5 MB made here going from one to the other over the run's network (run/net/relay.mjs). The tracker is
// this script's, on the loopback. Prints the time the file took. With --no-net neither site has a network. With --dht
// the torrent names no tracker, only a DHT node (BEP 5) of this script's.
import { createHash, randomBytes } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { open } from '../run/open.mjs'

const [program, share, to, flag] = process.argv.slice(2)
if (to === undefined) { console.error('usage: torrent.mjs <qbittorrent.wasm> <share> <out> [--no-net]'); process.exit(64) }
const out = resolve(to)
const net = flag !== '--no-net'
const dht = flag === '--dht'
const NODE = 47816
const TRACKER = 47812
const PIECE = 64 * 1024
const SIZE = 5 * 1024 * 1024

const data = Buffer.alloc(SIZE)
for (let at = 0, i = 0; at < SIZE; at += 32, i++) createHash('sha256').update(`block ${i}`).digest().copy(data, at)
const want = createHash('sha256').update(data).digest('hex')
const encode = (value) => {
  if (Array.isArray(value)) return Buffer.concat([Buffer.from('l'), ...value.map(encode), Buffer.from('e')])
  if (Buffer.isBuffer(value)) return Buffer.concat([Buffer.from(`${value.length}:`), value])
  if (typeof value === 'string') return encode(Buffer.from(value))
  if (typeof value === 'number') return Buffer.from(`i${value}e`)
  return Buffer.concat([Buffer.from('d'), ...Object.keys(value).sort().flatMap((key) => [encode(key), encode(value[key])]), Buffer.from('e')])
}
const pieces = []
for (let at = 0; at < SIZE; at += PIECE) pieces.push(createHash('sha1').update(data.subarray(at, at + PIECE)).digest())
// An address the relay brings to the loopback: libtorrent keeps its DHT off addresses that name the loopback.
const found = dht ? { nodes: [['198.51.100.7', NODE]] } : { announce: `http://127.0.0.1:${TRACKER}/announce` }
const torrent = encode({ ...found, info: { name: 'data.bin', length: SIZE, 'piece length': PIECE, pieces: Buffer.concat(pieces) } })

const ports = new Set()
const tracker = createServer((request, response) => {
  const port = Number(new URL(request.url ?? '/', 'http://x').searchParams.get('port'))
  if (port > 0) ports.add(port)
  const peers = Buffer.concat([...ports].filter((one) => one !== port).map((one) => Buffer.from([127, 0, 0, 1, one >> 8, one & 255])))
  response.end(Buffer.concat([Buffer.from(`d8:intervali2e12:min intervali2e5:peers${peers.length}:`), peers, Buffer.from('e')]))
})
await new Promise((done) => tracker.listen(TRACKER, '127.0.0.1', done))

/** Of a query only the transaction, the question and the port announced are needed: each is found by its key. */
const field = (message, key) => {
  const at = message.indexOf(`${key.length}:${key}`)
  if (at < 0) return undefined
  const from = at + key.length + 2
  const colon = message.indexOf(':', from)
  return message.subarray(colon + 1, colon + 1 + Number(message.subarray(from, colon)))
}
const known = new Map()
const id = randomBytes(20)
const node = createSocket('udp4')
node.on('message', (message, from) => {
  const what = String(field(message, 'q'))
  const t = field(message, 't')
  if (t === undefined || what === 'undefined') return
  const reply = { id }
  if (what === 'find_node' || what === 'get_peers') reply.nodes = Buffer.alloc(0)
  if (what === 'get_peers') {
    reply.token = Buffer.from('tok')
    const values = [...known].filter(([each]) => each !== from.port).map(([, port]) => Buffer.from([127, 0, 0, 1, port >> 8, port & 255]))
    if (values.length > 0) reply.values = values
  }
  if (what === 'announce_peer') {
    const port = /12:implied_porti1e/.test(message.toString('latin1')) ? from.port : Number(/4:porti(\d+)e/.exec(message.toString('latin1'))?.[1])
    if (port > 0) { known.set(from.port, port); ports.add(port) }
  }
  node.send(encode({ t, y: 'r', r: reply }), from.port, from.address)
})
await new Promise((done) => node.bind(NODE, '127.0.0.1', done))

const site = (name, holds, port, save) => {
  const files = join(out, name, 'files')
  rmSync(join(out, name), { recursive: true, force: true })
  mkdirSync(files, { recursive: true })
  cpSync(share, files, { recursive: true })
  writeFileSync(join(files, 't.torrent'), torrent)
  if (holds) writeFileSync(join(files, 'data.bin'), data)
  return {
    program: resolve(program), files, width: 800, height: 600, limit: 300, out: join(out, name), net,
    env: { FONTCONFIG_FILE: '/orivon/app/fonts.conf', HOME: '/tmp', LANG: 'C.UTF-8', QT_QPA_PLATFORM: 'wayland' },
    args: ['--confirm-legal-notice', '--skip-dialog=true', '--add-stopped=false', `--torrenting-port=${port}`, `--save-path=${save}`, '/orivon/app/t.torrent'],
    steps: [{ type: 'sleep', ms: 6000 }, { type: 'shot', name: 'started' }]
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
let over = false
let announce
const seeding = new Promise((done) => { announce = done })
const seed = open(site('seed', true, 47813, '/orivon/app'), {
  keep: async ({ page }) => {
    while (net && !ports.has(47813)) await sleep(200)
    announce()
    while (!over) await sleep(200)
    writeFileSync(join(out, 'seed', 'end.png'), await page.screenshot())
  }
})
await Promise.race([seeding, seed])

let took
let first
const fetching = open(site('fetch', false, 47814, '/orivon/app/downloads'), {
  keep: async ({ page }) => {
    const from = Date.now()
    while (Date.now() - from < (net ? 150000 : 8000)) {
      const got = await page.evaluate(async () => {
        const bytes = await globalThis.harness.read('data.bin')
        if (bytes === undefined) return undefined
        const sum = await crypto.subtle.digest('SHA-256', bytes.slice())
        return { size: bytes.length, sum: [...new Uint8Array(sum)].map((each) => each.toString(16).padStart(2, '0')).join('') }
      })
      if (got !== undefined && first === undefined) first = Date.now()
      if (got?.sum === want) { took = Date.now() - first; break }
      await sleep(100)
    }
    await sleep(2500)
    writeFileSync(join(out, 'fetch', 'end.png'), await page.screenshot())
  }
})
const fetched = await fetching
over = true
const seeded = await seed
tracker.closeAllConnections(); tracker.close(); node.close()
console.log(JSON.stringify({ net, dht, size: SIZE, arrived: took !== undefined, ms: took, mbPerSecond: took === undefined ? undefined : Math.round(SIZE / 1048576 / (took / 1000) * 10) / 10, ports: [...ports], seed: seeded.error, fetch: fetched.error }))
process.exit(net === (took !== undefined) ? 0 : 1)
