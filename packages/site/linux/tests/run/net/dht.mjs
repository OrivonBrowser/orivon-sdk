#!/usr/bin/env node
// dht.mjs <qbittorrent.wasm> <its files> <out> pages|linux-seeds|linux-fetches [address|name]: a 5 MiB torrent with no
// tracker and no node named in it, found by DHT alone from one bootstrap node of this computer, which the page's client
// is told by its address or by the name `bootstrap.test`. The peers are two pages, or a page and a libtorrent here.
// It says how long the peer took and whether what arrived is what was sent. Needs python3-libtorrent and a card.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { open } from '../open.mjs'

const [program, shipped, to, mode = 'pages', how = 'address'] = process.argv.slice(2)
if (to === undefined || !['pages', 'linux-seeds', 'linux-fetches'].includes(mode) || !['address', 'name'].includes(how)) {
  console.error('usage: dht.mjs <qbittorrent.wasm> <files> <out> pages|linux-seeds|linux-fetches [address|name]')
  process.exit(64)
}
const own = Object.values(networkInterfaces()).flat().find((one) => one?.family === 'IPv4' && !one.internal)?.address
if (own === undefined) throw new Error('no card with an IPv4 address: DHT does not run on the loopback')
const out = resolve(to)
rmSync(out, { recursive: true, force: true })
const [BOOT, SEED, FETCH] = [47816, 47813, 47814]

const blocks = []
for (let i = 0; i < 5 * 1024 * 32; i++) blocks.push(createHash('sha256').update(`block ${String(i)}`).digest())
const data = Buffer.concat(blocks)
const want = createHash('sha256').update(data).digest('hex')
const encode = (value) => {
  if (Buffer.isBuffer(value)) return Buffer.concat([Buffer.from(`${String(value.length)}:`), value])
  if (typeof value === 'string') return encode(Buffer.from(value))
  if (typeof value === 'number') return Buffer.from(`i${String(value)}e`)
  return Buffer.concat([Buffer.from('d'), ...Object.keys(value).sort().flatMap((key) => [encode(key), encode(value[key])]), Buffer.from('e')])
}
const PIECE = 64 * 1024
const pieces = []
for (let at = 0; at < data.length; at += PIECE) pieces.push(createHash('sha1').update(data.subarray(at, at + PIECE)).digest())
const torrent = encode({ info: { name: 'data.bin', length: data.length, 'piece length': PIECE, pieces: Buffer.concat(pieces) } })

const boot = how === 'name' ? 'bootstrap.test' : own
function folder (name, holds) {
  const at = join(out, name)
  mkdirSync(join(at, 'profile/qBittorrent/config'), { recursive: true })
  cpSync(resolve(shipped), at, { recursive: true })
  writeFileSync(join(at, 't.torrent'), torrent)
  if (holds) writeFileSync(join(at, 'data.bin'), data)
  writeFileSync(join(at, 'profile/qBittorrent/config/qBittorrent.conf'), `[BitTorrent]\nSession\\DHTBootstrapNodes=${boot}:${String(BOOT)}\nSession\\LSDEnabled=false\n\n[LegalNotice]\nAccepted=true\n`)
  return at
}

const nodes = []
const lines = []
function node (role, port, ...more) {
  const child = spawn('/usr/bin/python3.12', ['-I', join(dirname(fileURLToPath(import.meta.url)), 'dht-node.py'), role, own, String(port), ...more], { stdio: ['ignore', 'pipe', 'inherit'] })
  nodes.push(child)
  let rest = ''
  child.stdout.on('data', (chunk) => {
    const parts = (rest + String(chunk)).split('\n')
    rest = parts.pop() ?? ''
    for (const line of parts) { lines.push({ role, at: Number(line.split(' ')[0]), text: line.slice(line.indexOf(' ') + 1) }); console.log(`${role}: ${line}`) }
  })
}
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
async function until (test, limit) {
  for (const end = Date.now() + limit; Date.now() < end; await sleep(100)) { const found = await test(); if (found) return found }
  return undefined
}
const heard = (role, part) => lines.find((one) => one.role === role && one.text.includes(part))
const announced = (port) => heard('boot', 'dht_announce') && lines.find((one) => one.role === 'boot' && one.text.includes('announce') && one.text.includes(`:${String(port)}`))

const runOf = (name, at, port, save) => ({
  program: resolve(program), files: at, out: join(out, `run-${name}`), width: 800, height: 600, limit: 420, net: true, lan: true, steps: [],
  env: { FONTCONFIG_FILE: '/orivon/app/fonts.conf', HOME: '/tmp', LANG: 'C.UTF-8', QT_QPA_PLATFORM: 'wayland' },
  args: ['--confirm-legal-notice', '--profile=/orivon/app/profile', '--skip-dialog=true', '--add-stopped=false', `--torrenting-port=${String(port)}`, `--save-path=${save}`, '/orivon/app/t.torrent']
})
let fetched = false
let result = { ok: false }
let began = 0
async function seedPage () {
  const at = folder('seed', true)
  return open(runOf('seed', at, SEED, '/orivon/app'), {
    screencast: false,
    keep: async ({ page }) => { await until(() => fetched, 300_000); writeFileSync(join(out, 'seed.png'), await page.screenshot()) }
  })
}
async function fetchPage () {
  const at = folder('fetch', false)
  began = Date.now()
  return open(runOf('fetch', at, FETCH, '/orivon/app/downloads'), {
    screencast: false,
    keep: async ({ page }) => {
      const sum = await until(() => page.evaluate(async (size) => {
        const bytes = await globalThis.harness.read('data.bin')
        if (bytes === undefined || bytes.length !== size) return undefined
        const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice()))].map((n) => n.toString(16).padStart(2, '0')).join('')
        return globalThis.lastHash === hash ? hash : void (globalThis.lastHash = hash)
      }, data.length), 180_000)
      // A file of the whole size may still have holes: wait for the right sum.
      const right = sum === want || await until(() => page.evaluate(async (wanted) => {
        const bytes = await globalThis.harness.read('data.bin')
        const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice()))].map((n) => n.toString(16).padStart(2, '0')).join('')
        return hash === wanted
      }, want), 60_000)
      result = { ok: right === true, wholeMs: Date.now() - began }
      await sleep(1500)
      writeFileSync(join(out, 'fetch.png'), await page.screenshot())
      fetched = true
    }
  })
}

node('boot', BOOT)
await until(() => heard('boot', 'up'), 10_000)
const runs = []
if (mode === 'linux-seeds') {
  const at = join(out, 'linux')
  mkdirSync(at, { recursive: true })
  writeFileSync(join(at, 't.torrent'), torrent)
  writeFileSync(join(at, 'data.bin'), data)
  node('seed', SEED, join(at, 't.torrent'), at, String(BOOT))
} else runs.push(seedPage())
console.log(`seed announced: ${String(Boolean(await until(() => announced(SEED), 180_000)))}`)
if (mode === 'linux-fetches') {
  const at = join(out, 'linux')
  mkdirSync(at, { recursive: true })
  writeFileSync(join(at, 't.torrent'), torrent)
  began = Date.now()
  node('fetch', FETCH, join(at, 't.torrent'), at, String(BOOT))
  const whole = await until(() => heard('fetch', 'whole'), 180_000)
  result = { ok: whole?.text === `whole ${want}`, wholeMs: (whole?.at ?? Date.now()) - began, peerMs: (heard('fetch', 'peer')?.at ?? NaN) - began }
  fetched = true
} else runs.push(fetchPage())
const done = await Promise.all(runs)
for (const each of nodes) each.kill()
for (const [i, each] of done.entries()) if (each.error !== null) console.log(`run ${String(i)}: ${each.error}`)
console.log(JSON.stringify({ mode, how, boot, ...result, began }))
process.exit(result.ok ? 0 : 1)
