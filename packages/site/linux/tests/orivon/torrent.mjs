#!/usr/bin/env node
// torrent.mjs <programs folder> [http|udp|dht]: the 5 MB torrent the two sites of e2e-torrent share, made as a torrent client
// makes one: the file and its .torrent for the site that has it, the .torrent alone for the site that fetches it, with the
// program's own files (qbittorrent.files) beside them. The peers find each other the way the second word says, all on this
// computer and answered by the spec: an HTTP tracker (the default), a UDP tracker, or a DHT node named in the torrent.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join, resolve } from 'node:path'

const [programs, kind = 'http'] = process.argv.slice(2)
if (programs === undefined || !['http', 'udp', 'dht'].includes(kind)) {
  console.error('usage: torrent.mjs <programs folder> [http|udp|dht]')
  process.exit(2)
}
// A DHT node runs on a card, never on the loopback: libtorrent keeps its own there off it.
const own = Object.values(networkInterfaces()).flat().find((one) => one?.family === 'IPv4' && !one.internal)?.address ?? '127.0.0.1'

const PIECE = 64 * 1024
// The same bytes each time, so that the spec knows them: a counter run through a hash.
const blocks = []
for (let i = 0; i < 5 * 1024 * 32; i++) blocks.push(createHash('sha256').update(`block ${String(i)}`).digest())
const data = Buffer.concat(blocks)

const encode = (value) => {
  if (Buffer.isBuffer(value)) return Buffer.concat([Buffer.from(`${String(value.length)}:`), value])
  if (typeof value === 'string') return encode(Buffer.from(value))
  if (typeof value === 'number') return Buffer.from(`i${String(value)}e`)
  if (Array.isArray(value)) return Buffer.concat([Buffer.from('l'), ...value.map(encode), Buffer.from('e')])
  return Buffer.concat([Buffer.from('d'), ...Object.keys(value).sort().flatMap((key) => [encode(key), encode(value[key])]), Buffer.from('e')])
}
const pieces = []
for (let at = 0; at < data.length; at += PIECE) pieces.push(createHash('sha1').update(data.subarray(at, at + PIECE)).digest())
const info = { name: 'data.bin', length: data.length, 'piece length': PIECE, pieces: Buffer.concat(pieces) }
const found = { http: { announce: 'http://127.0.0.1:47812/announce' }, udp: { announce: 'udp://127.0.0.1:47815/announce' }, dht: { nodes: [[own, 47816]] } }
const torrent = encode({ ...found[kind], info })

for (const [site, holds] of [['seed', true], ['fetch', false]]) {
  const folder = join(resolve(programs), `torrent-${site}.files`)
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  if (existsSync(join(resolve(programs), 'qbittorrent.files'))) cpSync(join(resolve(programs), 'qbittorrent.files'), folder, { recursive: true })
  writeFileSync(join(folder, 't.torrent'), torrent)
  if (holds) writeFileSync(join(folder, 'data.bin'), data)
}
console.log(`${kind}: data.bin, ${String(data.length)} bytes, sha256 ${createHash('sha256').update(data).digest('hex')}`)
