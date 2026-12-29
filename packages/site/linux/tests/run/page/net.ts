// The harness's `orivon.net`: TCP and UDP to this computer through the run's relay (net/relay.mjs), and the refusal a browser
// gives for what it does not.
type Told = { localAddress?: string, localPort?: number, remoteAddress?: string, remotePort?: number, connection?: number, end?: boolean }

const refusal = (code: string): Error => Object.assign(new Error(code), { name: 'OrivonError', code })
// The credit a socket's reader is ahead by before the relay is told to stop; WebSocket has no such signal of its own,
// so what has not been read waits here.
let ids = 0

function handle () {
  let done: (error?: Error) => void = () => {}
  const closed = new Promise<void>((resolve, reject) => { done = (error) => { if (error === undefined) resolve(); else reject(error) } })
  closed.catch(() => {})
  return { id: `relay-${String(++ids)}`, closed, done }
}

async function open (url: string): Promise<{ ws: WebSocket, first: Told, later: (on: (data: MessageEvent) => void) => void }> {
  const ws = new WebSocket(url)
  ws.binaryType = 'arraybuffer'
  const queued: MessageEvent[] = []
  let listener: ((data: MessageEvent) => void) | undefined
  const first = await new Promise<Told>((resolve, reject) => {
    let told = false
    ws.onmessage = (event) => {
      if (!told) { told = true; resolve(JSON.parse(String(event.data)) as Told) }
      else if (listener === undefined) queued.push(event)
      else listener(event)
    }
    ws.onclose = (event) => { reject(refusal(event.reason === 'ECONNREFUSED' ? 'refused' : event.reason === 'EADDRINUSE' ? 'limit' : event.reason || 'io')) }
  })
  return { ws, first, later: (on) => { listener = on; for (const each of queued.splice(0)) on(each) } }
}

async function socket (url: string) {
  const { ws, first, later } = await open(url)
  const base = handle()
  let input: ReadableStreamDefaultController<Uint8Array> | undefined
  let ended = false
  const readable = new ReadableStream<Uint8Array>({ start: (controller) => { input = controller } }, { highWaterMark: 1 << 20, size: (chunk) => chunk.byteLength })
  const end = (): void => { if (!ended) { ended = true; input?.close() } }
  later((event) => {
    if (typeof event.data === 'string') end()
    else if (!ended) input?.enqueue(new Uint8Array(event.data as ArrayBuffer))
  })
  ws.onclose = (event) => {
    if (event.code === 4000) { if (!ended) { ended = true; input?.error(refusal('reset')) }; base.done(refusal('reset')) }
    else { end(); base.done() }
  }
  const writable = new WritableStream<Uint8Array>({
    write: async (chunk) => {
      if (ws.readyState !== WebSocket.OPEN) throw refusal('closed')
      ws.send(chunk.slice())
      while (ws.bufferedAmount > 1 << 20) await new Promise((resolve) => setTimeout(resolve, 2))
    },
    close: () => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ end: true })) },
    abort: () => { ws.close(1000) }
  })
  const close = async (): Promise<void> => { ws.close(1000) }
  return {
    id: base.id, closed: base.closed, close, reset: close, readable, writable,
    localAddress: first.localAddress ?? '127.0.0.1', localPort: first.localPort ?? 0,
    remoteAddress: first.remoteAddress ?? '127.0.0.1', remotePort: first.remotePort ?? 0,
    setNoDelay: async () => {}, setKeepAlive: async () => {}
  }
}

type Datagram = { data: Uint8Array, address: string, port: number, family: 'IPv4' }

async function datagrams (url: string) {
  const { ws, first, later } = await open(url)
  const base = handle()
  let input: ReadableStreamDefaultController<Datagram> | undefined
  let droppedInbound = 0
  const readable = new ReadableStream<Datagram>({ start: (controller) => { input = controller } }, { highWaterMark: 512 })
  later((event) => {
    const bytes = new Uint8Array(event.data as ArrayBuffer)
    if ((input?.desiredSize ?? 0) <= 0) { droppedInbound++; return }
    input?.enqueue({ data: bytes.slice(6), address: bytes.slice(0, 4).join('.'), port: (bytes[4] ?? 0) << 8 | (bytes[5] ?? 0), family: 'IPv4' })
  })
  ws.onclose = () => { try { input?.close() } catch {} base.done() }
  const writable = new WritableStream<Datagram>({
    write: (each) => {
      const at = each.address.split('.').map(Number)
      if (ws.readyState !== WebSocket.OPEN || at.length !== 4) return
      const bytes = new Uint8Array(6 + each.data.byteLength)
      bytes.set([...at, each.port >> 8, each.port & 255])
      bytes.set(each.data, 6)
      ws.send(bytes)
    }
  })
  return {
    id: base.id, closed: base.closed, close: async () => { ws.close(1000) }, readable, writable,
    localAddress: '0.0.0.0', localPort: first.localPort ?? 0,
    get droppedInbound () { return droppedInbound }, droppedOutbound: 0, refusals: new ReadableStream()
  }
}

export function relayNet (relay: string) {
  return {
    connect: async (opts: { host: string, port: number }) => await socket(`${relay}/connect?host=${encodeURIComponent(opts.host)}&port=${String(opts.port)}`),
    listen: async (opts: { port: number, scope?: string }) => {
      const { ws, first, later } = await open(`${relay}/listen?port=${String(opts.port)}&scope=${opts.scope ?? 'network'}`)
      const base = handle()
      const connections = new ReadableStream({
        start: (controller) => {
          later((event) => { const told = JSON.parse(String(event.data)) as Told; void socket(`${relay}/take?id=${String(told.connection)}`).then((each) => { controller.enqueue(each) }, () => {}) })
          ws.onclose = () => { controller.close(); base.done() }
        }
      })
      return { id: base.id, closed: base.closed, close: async () => { ws.close(1000) }, connections, localAddress: '127.0.0.1', localPort: first.localPort ?? opts.port }
    },
    lookup: async (opts: { hostname: string }) => {
      if (opts.hostname.endsWith('.test')) {
        const { ws, first } = await open(`${relay}/lookup?name=${encodeURIComponent(opts.hostname)}`)
        ws.close(1000)
        return [{ address: first.remoteAddress ?? '', family: 'IPv4' as const }]
      }
      if (opts.hostname !== 'localhost' && !/^\d{1,3}(\.\d{1,3}){3}$/.test(opts.hostname)) throw refusal('notFound')
      return [{ address: opts.hostname === 'localhost' ? '127.0.0.1' : opts.hostname, family: 'IPv4' as const }]
    },
    // A program that listens looks for a card that is not the loopback: one address of the private range stands for it.
    localAddresses: async () => [{ address: '192.168.0.2', family: 'IPv4' as const }],
    udpBind: async (opts: { port: number, scope?: string }) => await datagrams(`${relay}/udp?port=${String(opts.port)}&scope=${opts.scope ?? 'network'}`)
  }
}
