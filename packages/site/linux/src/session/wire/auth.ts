// The server's side of the authentication that comes before the first message. Only EXTERNAL: the socket is
// reached by the program's own family and by nobody else, so the uid it says is taken.

const MAX_LINE = 16 * 1024
/** A client says four. */
const MAX_LINES = 64

export type AuthStep =
  | { done: false, reply: string }
  | { done: true, reply: string, rest: Uint8Array }

export class AuthError extends Error {}

export class Auth {
  private held = new Uint8Array(0)
  private zero = false
  private accepted = false
  private waitingData = false
  private lines = 0
  unixFds = false

  /** `guid`: the bus's id. `passing`: whether this connection can carry file descriptors. */
  private readonly guid: string
  private readonly passing: boolean
  constructor (guid: string, passing: boolean) {
    this.guid = guid
    this.passing = passing
  }

  /** Takes what arrived; answers the lines to send, and what followed `BEGIN`. */
  feed (bytes: Uint8Array): AuthStep {
    let data = bytes
    if (!this.zero) {
      if (data[0] !== 0) throw new AuthError('the first byte is not zero')
      this.zero = true
      data = data.subarray(1)
    }
    const all = new Uint8Array(this.held.length + data.length)
    all.set(this.held)
    all.set(data, this.held.length)
    let at = 0
    let reply = ''
    for (;;) {
      const end = all.indexOf(10, at)
      if (end < 0) break
      if (end === at || all[end - 1] !== 13) throw new AuthError('a line without CR LF')
      if (end - at > MAX_LINE || ++this.lines > MAX_LINES) throw new AuthError('authentication that does not end')
      const line = String.fromCharCode(...all.subarray(at, end - 1))
      at = end + 1
      if (line === 'BEGIN') {
        if (!this.accepted) throw new AuthError('BEGIN before authentication')
        this.held = new Uint8Array(0)
        return { done: true, reply, rest: all.slice(at) }
      }
      reply += this.line(line) + '\r\n'
    }
    this.held = all.slice(at)
    if (this.held.length > MAX_LINE) throw new AuthError('an authentication line without an end')
    return { done: false, reply }
  }

  private line (line: string): string {
    const [command, mechanism, initial] = line.split(' ')
    switch (command) {
      case 'AUTH': {
        if (mechanism !== 'EXTERNAL') return 'REJECTED EXTERNAL'
        if (initial === undefined) { this.waitingData = true; return 'DATA' }
        return this.accept(initial)
      }
      case 'DATA': {
        if (!this.waitingData) return 'ERROR "no data asked for"'
        this.waitingData = false
        return this.accept(mechanism ?? '')
      }
      case 'NEGOTIATE_UNIX_FD': {
        if (!this.accepted) return 'ERROR "authenticate first"'
        if (!this.passing) return 'ERROR "this socket passes no descriptors"'
        this.unixFds = true
        return 'AGREE_UNIX_FD'
      }
      case 'CANCEL': case 'ERROR': this.accepted = false; return 'REJECTED EXTERNAL'
      default: return 'ERROR "unknown command"'
    }
  }

  private accept (hex: string): string {
    if (!/^([0-9a-fA-F]{2})*$/.test(hex) || hex.length > 64) return 'REJECTED EXTERNAL'
    this.accepted = true
    return `OK ${this.guid}`
  }
}
