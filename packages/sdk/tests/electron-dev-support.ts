// What the specs of `start` for an Electron app whose page has a dev server of its own share: the toy app with that dev server
// (`fixtures/electron-dev/dev-server.js`, the files of the folder on a port the system picks), `start` run in it with the real shim,
// and the reload events the proxy sends, read as they come.
import { readFileSync } from 'node:fs'
import { expect } from 'vitest'
import type { BootConfig } from '../src/electron/boot-config.ts'
import { RELOAD_EVENTS } from '../src/dev/proxy-reload.ts'
import { ENV, start } from './dev-site-support.ts'
import type { Started } from './dev-site-support.ts'
import { toyProject } from './electron-support.ts'
import { SHIM } from './own-bundler-support.ts'
import { FIXTURES } from './support.ts'

/** The toy app with a dev server for its page, and a second page that the list does not name. */
export const DEV_TOY = {
  'dev-server.js': readFileSync(`${FIXTURES}electron-dev/dev-server.js`, 'utf8'),
  'orivon.json': JSON.stringify({ name: 'Toy notes', electron: { main: 'main.js', preload: 'preload.js', page: 'index.html', start: 'node dev-server.js' } }),
  'about.html': '<!doctype html>\n<html><head><title>About</title><script src="classic.js"></script></head><body></body></html>\n'
}

/** What the toy dev server writes in each page it serves. */
export const SERVED_BY = '<meta name="generator" content="toy dev server">'

/** The tag of a boot script, by an address from the page's folder or from the root. */
export const BOOT_TAG = /src="\/?(orivon-electron\/boot\.[0-9a-f]{8}\.js)"/

/** `start` in the toy app with a dev server, with `files` written over it and `prepare` run in its folder first, once it says where to open it. */
export async function startDevToy (files: Readonly<Record<string, string>> = {}, prepare: (dir: string) => void = () => undefined): Promise<{ run: Started, dir: string, port: number }> {
  const project = toyProject({ ...DEV_TOY, ...files })
  prepare(project.dir)
  const run = await start(project.dir, [], {}, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
  await Promise.race([run.line((line) => line.startsWith('Web3site ready')), run.done.then((code) => { throw new Error(`start ended with ${String(code)}: ${run.out.join(' | ')}`) })])
  return { run, dir: project.dir, port: run.port ?? 0 }
}

/** The boot script a page names, from the site's root. */
export const bootOf = (text: string): string => BOOT_TAG.exec(text)?.[1] ?? 'none'

/** The config a boot script calls the boot with. */
export const configOf = (boot: string): BootConfig => JSON.parse(/\n__orivonElectronBoot\((\{.*\})\)\n$/.exec(boot)?.[1] ?? '{}') as BootConfig

/** The stream of reload events through the proxy at `port`: the next event each time `next` is called, or `undefined` when none comes in `ms`. */
export async function reloads (port: number): Promise<{ next: (ms?: number) => Promise<string | undefined>, close: () => void }> {
  const stop = new AbortController()
  const answer = await fetch(`http://127.0.0.1:${String(port)}/${RELOAD_EVENTS}`, { signal: stop.signal })
  expect(answer.headers.get('content-type')).toBe('text/event-stream')
  const reader = answer.body?.getReader()
  const decoder = new TextDecoder()
  let held = ''
  let reading: Promise<void> | undefined
  const read = async (): Promise<void> => {
    const got = await reader?.read()
    if (got !== undefined && !got.done) held += decoder.decode(got.value, { stream: true })
  }
  return {
    next: async (ms = 30_000) => {
      const deadline = Date.now() + ms
      while (!held.includes('\n\n')) {
        const left = deadline - Date.now()
        if (left <= 0) return undefined
        reading ??= read().finally(() => { reading = undefined })
        await Promise.race([reading, new Promise<void>((resolve) => { setTimeout(resolve, left) })])
      }
      const end = held.indexOf('\n\n')
      const event = held.slice(0, end)
      held = held.slice(end + 2)
      return event
    },
    close: () => { stop.abort() }
  }
}
