// How a page `start` serves loads again when what it is made from changes: a script of the SDK's own that the page loads, and a
// stream of server-sent events the script listens to. The first event names what the pages are made from; a later one that names
// something else, after a change or from another server, reloads the page. The static adapter's server answers the stream for the
// pages it serves (`adapters/static-serve.ts`); the proxy answers it for a page hook whose pages change without an edit the dev
// server sees (`proxy.ts`). Both are on loopback, and the stream holds a connection open, so the streams open at once are counted.
// A page of a site that waits for its permissions loads the same script at a second address, ahead of the visitor page's tags, so it
// runs while the page is held; the stream beside that address is the proxy's, and tells the page when what the site asks for changed.
import type { ServerResponse } from 'node:http'

/** The script a served page loads to reload itself, and the stream it listens to: two addresses at the site's root. */
export const RELOAD_SCRIPT = 'orivon-start/reload.js'
export const RELOAD_EVENTS = 'orivon-start/events'
export const RELOAD_TAG = `<script src="/${RELOAD_SCRIPT}"></script>`
export const RELOAD_CODE = `(() => {
  const events = new EventSource(new URL('events', document.currentScript.src))
  let made
  events.onmessage = (event) => {
    if (made !== undefined && made !== event.data) location.reload()
    made = event.data
  }
})()
`

/**
 * The script and the stream of a page that waits for its permissions. The script is `RELOAD_CODE`, which listens to the `events` beside
 * its own address, so this stream is told apart from the one of the pages' own changes.
 */
export const WAIT_SCRIPT = 'orivon-start/wait/reload.js'
export const WAIT_EVENTS = 'orivon-start/wait/events'
export const WAIT_TAG = `<script src="/${WAIT_SCRIPT}"></script>`

/** More than the tabs a developer keeps open on one site; a stream asked past it is refused, and its page does not reload. */
export const MOST_STREAMS = 64

export interface ReloadStreams {
  /** Answers a request for the stream with it: the first event at once, then one at each change. Refused past `MOST_STREAMS`. */
  open (res: ServerResponse, head: boolean): void
  /** Says the pages changed: every open stream gets the event that reloads its page. */
  changed (): void
  /** Ends every open stream. */
  close (): void
}

/** One line of the stream: the name of what the pages are made from now. */
const eventOf = (made: string): string => `data: ${made}\n\n`

export function reloadStreams (most = MOST_STREAMS): ReloadStreams {
  const started = Date.now().toString(36)
  let passes = 0
  const open = new Set<ServerResponse>()
  const made = (): string => `${started}.${String(passes)}`
  return {
    open (res, head) {
      if (!head && open.size >= most) {
        res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
        res.end()
        return
      }
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
      if (head) {
        res.end()
        return
      }
      res.write(eventOf(made()))
      open.add(res)
      res.on('close', () => { open.delete(res) })
    },
    changed () {
      passes += 1
      for (const stream of open) stream.write(eventOf(made()))
    },
    close () {
      for (const stream of open) stream.end()
      open.clear()
    }
  }
}
