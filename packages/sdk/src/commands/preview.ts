// `orivon-sdk preview`: the site folder served on 127.0.0.1 as an installed site is answered, so the address can be opened in
// Orivon before the site is published. For a project with a `build`, the folder is the one the last build made, and a build
// that is stale is refused before a port is opened. Nothing is written, fitted or rewritten: the folder is served byte for byte.
import type { CommandSpec, Parsed } from '../args.ts'
import { refuseStale } from '../bundle/build-record.ts'
import { prepare } from '../bundle/prepare.ts'
import { loadCompat } from '../compat.ts'
import { PORT_RANGE, siteNameOf } from '../config.ts'
import { problem } from '../findings.ts'
import type { Io } from '../main.ts'
import { holdSite } from '../preview/answer.ts'
import { listen } from '../preview/serve.ts'
import * as words from '../words.ts'

export const spec: CommandSpec = { values: ['port', 'config'], switches: ['quiet'] }

/** The port when `--port` names none: a fixed one, because Orivon keeps a site's grant for its address and a moved port asks again. */
export const PREVIEW_PORT = 4781

/** What a finding about the port names as its place. */
const PORT_FLAG = '--port'

export interface PreviewOptions {
  /** The port to listen on, in place of `--port` and the default; 0 asks the system for a free one. */
  port?: number
  /** Ends the command; by default Ctrl+C (SIGINT) and SIGTERM do. */
  signal?: AbortSignal
  /** Called once the server listens, with where. */
  listening?: (at: { address: string, port: number }) => void
}

/** The signals that end the command, as an abort, and the way to stop listening for them. */
function interrupts (): { signal: AbortSignal, release: () => void } {
  const stop = new AbortController()
  const end = (): void => { stop.abort() }
  const names = ['SIGINT', 'SIGTERM'] as const
  for (const name of names) process.once(name, end)
  return { signal: stop.signal, release: () => { for (const name of names) process.off(name, end) } }
}

/** The port `--port` names, undefined when it names none, or null when it is not one. */
function portOf (value: string | undefined): number | undefined | null {
  if (value === undefined) return undefined
  const port = /^\d+$/.test(value) ? Number(value) : Number.NaN
  return port >= PORT_RANGE.min && port <= PORT_RANGE.max ? port : null
}

export async function run (parsed: Parsed, io: Io, options: PreviewOptions = {}): Promise<number> {
  const config = parsed.values['config']
  const flag = portOf(parsed.values['port'])
  if (flag === null) {
    io.err(words.usageError(words.previewPortInvalid(parsed.values['port'] ?? '')))
    return 2
  }
  if (refuseStale(io, config)) return 1
  const { findings, prepared } = await prepare(io.cwd, config)
  if (prepared === undefined) {
    for (const finding of findings) io.out(words.findingLine(finding))
    return 1
  }
  const wanted = options.port ?? flag ?? PREVIEW_PORT
  const listened = await listen({
    held: holdSite(prepared.declaration.files, prepared.manifest['entry']),
    root: prepared.siteDir,
    port: wanted,
    ...(parsed.switches.has('quiet') ? {} : { onRequest: (line: string) => { io.out(line) } })
  })
  if ('failed' in listened) {
    const inUse = listened.failed.code === 'EADDRINUSE'
    io.out(words.findingLine(problem(PORT_FLAG, inUse ? words.previewPortInUse(wanted) : words.previewListenFailed(wanted, listened.failed.message))))
    return 1
  }
  const { running } = listened
  const newest = loadCompat().at(-1)
  io.out(words.previewServing(siteNameOf(prepared.config), `http://${running.address}:${String(running.port)}`, newest === undefined ? words.doctorSyncedNone : words.doctorSyncedAt(newest.commit, newest.orivonVersion)))
  io.out(words.previewOpen)
  io.out(words.previewNot)
  options.listening?.({ address: running.address, port: running.port })
  const ending = options.signal === undefined ? interrupts() : { signal: options.signal, release: () => undefined }
  await new Promise<void>((done) => {
    if (ending.signal.aborted) done()
    else ending.signal.addEventListener('abort', () => { done() }, { once: true })
  })
  await running.close()
  ending.release()
  return 0
}
