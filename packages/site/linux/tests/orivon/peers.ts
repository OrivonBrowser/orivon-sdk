// What the two torrents of e2e-torrent find each other with, all on this computer: an HTTP tracker, a UDP tracker (BEP 15)
// and a DHT node (BEP 5). Each answers with the ports that announced to it.
import { createSocket } from 'node:dgram'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'

const HTTP = 47812
const UDP = 47815
const DHT = 47816

export interface Peers { ports: Set<number>, said: string[], close: () => Promise<void> }

/** Bencoded values as this node needs them. */
type Value = number | Buffer | Value[] | { [key: string]: Value }
const encode = (value: Value): Buffer => {
  if (Buffer.isBuffer(value)) return Buffer.concat([Buffer.from(`${String(value.length)}:`), value])
  if (typeof value === 'number') return Buffer.from(`i${String(value)}e`)
  if (Array.isArray(value)) return Buffer.concat([Buffer.from('l'), ...value.map(encode), Buffer.from('e')])
  return Buffer.concat([Buffer.from('d'), ...Object.keys(value).sort().flatMap((key) => [encode(Buffer.from(key)), encode(value[key] as Value)]), Buffer.from('e')])
}
function decode (bytes: Buffer): Value {
  let at = 0
  const one = (): Value => {
    const first = String.fromCharCode(bytes[at] ?? 0)
    if (first === 'i') { const end = bytes.indexOf('e', at); const n = Number(bytes.subarray(at + 1, end)); at = end + 1; return n }
    if (first === 'l') { at++; const list: Value[] = []; while (at < bytes.length && bytes[at] !== 101) list.push(one()); at++; return list }
    if (first === 'd') { at++; const map: { [key: string]: Value } = {}; while (at < bytes.length && bytes[at] !== 101) { const key = String(one()); map[key] = one() } at++; return map }
    const colon = bytes.indexOf(':', at)
    const n = Number(bytes.subarray(at, colon))
    if (colon < 0 || !Number.isInteger(n) || n < 0) throw new Error('not bencoded')
    at = colon + 1 + n
    return bytes.subarray(colon + 1, at)
  }
  return one()
}

export async function peers (): Promise<Peers> {
  const known = new Map<number, string>()
  const ports = new Set<number>()
  const said: string[] = []
  const heard = (how: string, port: number, address: string): void => {
    known.set(port, address)
    ports.add(port)
    said.push(`${how} ${address}:${String(port)}`)
  }
  const compact = (address: string, port: number): Buffer => Buffer.from([...address.split('.').map(Number), port >> 8, port & 255])
  const others = (port: number): Buffer[] => [...known].filter(([one]) => one !== port).map(([one, address]) => compact(address, one))

  const http = createServer((request, response) => {
    const port = Number(new URL(request.url ?? '/', 'http://x').searchParams.get('port'))
    if (port > 0) heard('http', port, '127.0.0.1')
    const list = Buffer.concat(others(port))
    response.end(encode({ interval: 2, 'min interval': 2, peers: list }))
  })

  const udp = createSocket('udp4')
  udp.on('message', (message, from) => {
    if (message.length < 16) return
    const action = message.readUInt32BE(8)
    const head = (answer: number): Buffer => { const out = Buffer.alloc(8); out.writeUInt32BE(answer, 0); message.copy(out, 4, 12, 16); return out }
    if (action === 0) udp.send(Buffer.concat([head(0), randomBytes(8)]), from.port, from.address)
    else if (action === 1 && message.length >= 98) {
      const port = message.readUInt16BE(96)
      heard('udp', port, '127.0.0.1')
      const counts = Buffer.alloc(12)
      counts.writeUInt32BE(2, 0)
      counts.writeUInt32BE(1, 8)
      udp.send(Buffer.concat([head(1), counts, ...others(port)]), from.port, from.address)
    }
  })

  const id = randomBytes(20)
  const dht = createSocket('udp4')
  dht.on('message', (message, from) => {
    let asked: { [key: string]: Value }
    try { asked = decode(message) as { [key: string]: Value } } catch { return }
    if (String(asked['y']) !== 'q') return
    const what = String(asked['q'])
    const reply: { [key: string]: Value } = { id }
    if (what === 'find_node' || what === 'get_peers') reply['nodes'] = Buffer.alloc(0)
    if (what === 'get_peers') {
      reply['token'] = Buffer.from('tok')
      const values = [...known].filter(([port, address]) => !(port === from.port && address === from.address)).map(([port, address]) => compact(address, port))
      if (values.length > 0) reply['values'] = values
    }
    if (what === 'announce_peer') {
      const given = asked['a'] as { [key: string]: Value }
      heard('dht', given['implied_port'] === 1 ? from.port : Number(given['port']), from.address)
    }
    dht.send(encode({ t: asked['t'] as Value, y: Buffer.from('r'), r: reply }), from.port, from.address)
  })

  const own = Object.values(networkInterfaces()).flat().find((one) => one?.family === 'IPv4' && !one.internal)?.address ?? '127.0.0.1'
  await new Promise<void>((resolve) => { http.listen(HTTP, '127.0.0.1', resolve) })
  await new Promise<void>((resolve) => { udp.bind(UDP, '127.0.0.1', resolve) })
  await new Promise<void>((resolve) => { dht.bind(DHT, own, resolve) })
  return {
    ports,
    said,
    close: async () => {
      http.closeAllConnections()
      udp.close()
      dht.close()
      await new Promise<void>((resolve) => { http.close(() => { resolve() }) })
    }
  }
}
