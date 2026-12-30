// An X11 client over a byte stream, little endian. Requests are written; replies, errors and events are told apart by their
// sequence numbers. Only what a window manager needs is here.

export interface Transport {
  send: (bytes: Uint8Array) => void
  close: () => void
}

export interface Screen { root: number, width: number, height: number, depth: number, visual: number }
export interface Setup { idBase: number, idMask: number, screen: Screen, maxRequest: number }

export class XError extends Error {
  readonly code: number
  readonly major: number
  readonly value: number
  constructor (code: number, major: number, value: number) {
    super(`X error ${code} for request ${major} (value 0x${value.toString(16)})`)
    this.code = code
    this.major = major
    this.value = value
  }
}

/** BadWindow or BadDrawable: the window was destroyed before the request about it arrived, which a window manager expects. */
export const isGone = (error: unknown): boolean => error instanceof XError && (error.code === 3 || error.code === 9)

interface Waiter { seq: number, resolve: (reply: DataView) => void, reject: (error: Error) => void }

/** A reply longer than this ends the connection: nothing a window manager reads comes near. */
const MAX_PACKET = 16 * 1024 * 1024

export class XStream {
  private buffer: Uint8Array = new Uint8Array(0)
  private sequence = 0
  private readonly waiting: Waiter[] = []
  private setup: Setup | undefined
  private ready: ((setup: Setup) => void) | undefined
  private failed: ((error: Error) => void) | undefined
  private ids = 0
  private dead = false
  get closed (): boolean { return this.dead }
  onEvent: (event: DataView, type: number, sent: boolean) => void = () => {}
  /** An error of a request nobody waits for. */
  onError: (error: XError) => void = () => {}

  private readonly transport: Transport
  constructor (transport: Transport) {
    this.transport = transport
  }

  /** The connection setup, without authorization. */
  open (): Promise<Setup> {
    const hello = new Uint8Array(12)
    hello[0] = 0x6c
    new DataView(hello.buffer).setUint16(2, 11, true)
    return new Promise((resolve, reject) => {
      this.ready = resolve
      this.failed = reject
      this.transport.send(hello)
    })
  }

  newId (): number {
    const setup = this.setup
    if (setup === undefined) throw new Error('the X connection is not open')
    const step = setup.idMask & -setup.idMask
    this.ids += step
    if (this.ids > setup.idMask) throw new Error('out of X ids')
    return (setup.idBase | this.ids) >>> 0
  }

  /** Writes one request. `bytes` has its opcode set; the length is filled in here. */
  request (bytes: Uint8Array): number {
    if (this.dead) return this.sequence
    if ((bytes.length & 3) !== 0) throw new Error('an X request is a multiple of 4 bytes')
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint16(2, bytes.length >> 2, true)
    this.sequence = (this.sequence + 1) & 0xffff
    this.transport.send(bytes)
    return this.sequence
  }

  reply (bytes: Uint8Array): Promise<DataView> {
    return new Promise((resolve, reject) => {
      if (this.dead) { reject(new Error('the X connection is closed')); return }
      this.waiting.push({ seq: this.request(bytes), resolve, reject })
    })
  }

  receive (chunk: Uint8Array): void {
    if (this.dead) return
    if (this.buffer.length === 0) this.buffer = new Uint8Array(chunk)  // a copy: a Buffer's slice is a view of it
    else {
      const joined = new Uint8Array(this.buffer.length + chunk.length)
      joined.set(this.buffer)
      joined.set(chunk, this.buffer.length)
      this.buffer = joined
    }
    while (!this.dead) {
      const used = this.setup === undefined ? this.readSetup() : this.readPacket()
      if (used === 0) break
      this.buffer = this.buffer.subarray(used)
    }
  }

  fail (reason: string): void {
    if (this.dead) return
    this.dead = true
    const error = new Error(reason)
    this.failed?.(error)
    for (const waiter of this.waiting.splice(0)) waiter.reject(error)
    this.transport.close()
  }

  private view (length: number): DataView { return new DataView(this.buffer.buffer, this.buffer.byteOffset, length) }

  private readSetup (): number {
    if (this.buffer.length < 8) return 0
    const total = 8 + this.view(8).getUint16(6, true) * 4
    if (this.buffer.length < total) return 0
    const view = this.view(total)
    if (view.getUint8(0) !== 1) { this.fail('the X server refused the connection'); return 0 }
    const vendor = view.getUint16(24, true)
    const formats = view.getUint8(29)
    const at = 40 + ((vendor + 3) & ~3) + formats * 8
    if (at + 40 > total || view.getUint8(28) === 0) { this.fail('the X setup is cut short'); return 0 }
    this.setup = {
      idBase: view.getUint32(12, true), idMask: view.getUint32(16, true), maxRequest: view.getUint16(26, true) * 4,
      screen: { root: view.getUint32(at, true), width: view.getUint16(at + 20, true), height: view.getUint16(at + 22, true), visual: view.getUint32(at + 32, true), depth: view.getUint8(at + 38) },
    }
    this.ready?.(this.setup)
    return total
  }

  private readPacket (): number {
    if (this.buffer.length < 32) return 0
    const head = this.view(32)
    const type = head.getUint8(0)
    let total = 32
    if (type === 1 || (type & 0x7f) === 35) total += head.getUint32(4, true) * 4
    if (total > MAX_PACKET) { this.fail(`an X packet of ${total} bytes`); return 0 }
    if (this.buffer.length < total) return 0
    const packet = new DataView(new Uint8Array(this.buffer.subarray(0, total)).buffer)
    const seq = head.getUint16(2, true)
    if (type === 0) {
      const error = new XError(head.getUint8(1), head.getUint8(10), head.getUint32(4, true))
      const waiter = this.take(seq)
      if (waiter === undefined) this.onError(error)
      else waiter.reject(error)
    } else if (type === 1) this.take(seq)?.resolve(packet)
    else this.onEvent(packet, type & 0x7f, (type & 0x80) !== 0)
    return total
  }

  private take (seq: number): Waiter | undefined {
    const at = this.waiting.findIndex(w => w.seq === seq)
    return at < 0 ? undefined : this.waiting.splice(at, 1)[0]
  }
}
