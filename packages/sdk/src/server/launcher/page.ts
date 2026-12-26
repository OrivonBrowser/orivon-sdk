// What the launcher page's one script calls: `launch` with the page's own globals, and the look at the port through
// Node's `http`, which the shim sends over `orivon.net`.
import { get } from 'node:http'
import type { RunningServer, ServerStart } from '../../plugins/types.ts'
import { launch } from './launch.ts'

const PROBE_MS = 2000

const probe = (url: string): Promise<boolean> => new Promise((done) => {
  const request = get(url, (answer) => {
    answer.resume()
    done(true)
  })
  request.on('error', () => { done(false) })
  request.setTimeout(PROBE_MS, () => { request.destroy() })
})

export function open (start: (options: ServerStart) => RunningServer, config: { server: ServerStart, port: number, name: string }): void {
  launch({
    ...config,
    start,
    document,
    window,
    locks: navigator.locks,
    probe,
    sleep: (ms) => new Promise((done) => { setTimeout(done, ms) }),
    log: (stream, line) => { (stream === 'stderr' ? console.warn : console.log)(line) }
  })
}
