// The body of a request on its way to the dev server. A dev server may answer before it has read the body (a 413 for a body that is too large)
// and close the connection. What it sent is then in this computer's buffer for the connection, and a write that finds the connection closed
// destroys it with that buffer unread: Node gives no way to read it after that. So the body is sent one piece at a time, each after a turn of the
// event loop, and the first pieces a millisecond apart, which leaves the loop waiting for the dev server between two writes where it would otherwise
// write as soon as it has the next piece. That makes the loss of an answer rarer and does not remove it: an answer that lands between the loop's
// last read of the connection and its next write is lost with the connection, and the proxy then says so (`closedWhileSending` in proxy.ts).
// Measured on one computer (Linux, Node 24), with a dev server in a process of its own that answers a 413 and closes, in rounds of 0.3 to 32 MiB: the
// answer was lost in 5 of 760 rounds, and in 54 of 500 with each piece after one turn of the loop only. The specs hold none of these numbers: they hold
// what the proxy says whichever way a round ends (dev-proxy-early-process.test.ts).
import type { ClientRequest, IncomingMessage } from 'node:http'
import { Transform } from 'node:stream'

/** How many pieces at the start of a body are sent a millisecond apart; the pieces after them are sent as fast as the dev server takes them. */
export const PACED_PIECES = 16

/** Sends what `from` carries on through `to`, and returns what stops it: the rest of the body is no longer written, and a body still coming is read and dropped. */
export function sendBody (from: IncomingMessage, to: ClientRequest): () => void {
  let pieces = 0
  const spaced = new Transform({
    transform (chunk: Buffer, _encoding, done) {
      pieces += 1
      if (pieces <= PACED_PIECES) setTimeout(() => { done(null, chunk) }, 1)
      else setImmediate(() => { done(null, chunk) })
    }
  })
  from.pipe(spaced).pipe(to)
  return () => {
    from.unpipe(spaced)
    spaced.unpipe(to)
    spaced.destroy()
    from.resume()
  }
}
