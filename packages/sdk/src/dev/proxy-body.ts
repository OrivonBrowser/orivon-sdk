// The body of a request on its way to the dev server. A dev server may answer before it has read the body (a 413 for a body that is too large)
// and close the connection. What it sent is then in this computer's buffer for the connection, and a write that finds the connection closed
// destroys it with that buffer unread: when the proxy writes as soon as the browser's data is in hand, in the same turn of the event loop that
// brought the dev server's answer, the write goes first and the answer is lost. The body is sent one piece at a time, each after a turn of the loop,
// so an answer that has arrived is read, and given to the browser, before the next write can fail.
import type { ClientRequest, IncomingMessage } from 'node:http'
import { Transform } from 'node:stream'

/** Sends what `from` carries on through `to`, and returns what stops it: the rest of the body is no longer written, and a body still coming is read and dropped. */
export function sendBody (from: IncomingMessage, to: ClientRequest): () => void {
  const spaced = new Transform({
    transform (chunk: Buffer, _encoding, done) {
      setImmediate(() => { done(null, chunk) })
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
