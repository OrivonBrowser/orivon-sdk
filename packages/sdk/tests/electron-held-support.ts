// What the specs that run a built Electron app's scripts share: the page the shim tests its own boot in
// (`src/shim-electron/tests/support/held-page.ts` of the shim's source, which loads the scripts a script adds and leaves the
// page's own alone), the `orivon` and `process` Orivon gives an app tab, and a small `fs` in memory, since this DOM has no files
// to grant. The spec stands in for the tab; the boot file the page names is evaluated as the page's first script is.
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { expect } from 'vitest'
import { SHIM_BOOTS } from './electron-support.ts'
import { SHIM } from './own-bundler-support.ts'

export const HELD_PAGE = join(SHIM, 'src/shim-electron/tests/support/held-page.ts')

interface Element { textContent: string | null }
/** As much of the shim's held page as the specs read. */
export interface Held {
  view: Record<string, unknown> & { eval: (source: string) => unknown }
  document: { querySelector: (selector: string) => Element | null, title: string, documentElement: { dataset: Record<string, string | undefined> } }
  global: Record<string, unknown>
  requested: string[]
  parsed: () => void
  loaded: () => void
  close: () => Promise<void>
}
export type OpenPage = (options: { html: string, files: Record<string, string>, url: string }) => Promise<Held>

/** Why the shim in reach cannot open the page, or undefined when it can. */
export function unable (): string | undefined {
  if (!SHIM_BOOTS) return `the shim at ${SHIM} has no electron/boot and electron/runtime`
  if (!existsSync(HELD_PAGE)) return `the shim at ${SHIM} has no src/shim-electron/tests/support/held-page.ts, the page its own boot is tested in`
  try {
    createRequire(HELD_PAGE).resolve('happy-dom')
    return undefined
  } catch {
    return `the shim at ${SHIM} has no happy-dom installed, which its held page is made of`
  }
}

/** `fs` as far as the toy's main process uses it, kept in a table the spec reads: added once the runtime script has run and before the main process does. */
const MEMORY_FS = `
;(() => {
  const kept = new Map()
  globalThis.keptFiles = kept
  globalThis.__orivonElectron.runtime.define('fs', {
    mkdirSync: () => undefined,
    writeFileSync: (file, text) => { kept.set(file, text) },
    readFileSync: (file) => kept.get(file)
  })
})()
`

/** As much of `orivon` as a start reads: the site's manifest, and the grant of its files the boot asks for. */
export const tabOrivon = (manifest: unknown, origin: string): unknown => ({
  version: 0,
  app: {
    manifest: () => Promise.resolve(manifest),
    grants: () => Promise.resolve([{ id: '0', origin, capability: 'fs', patterns: [], grantedAt: 0 }]),
    requestGrant: () => Promise.resolve(false),
    onOpenUrl: () => () => undefined,
    requestSchemeHandler: () => Promise.resolve(false),
    isSchemeHandler: () => Promise.resolve(false)
  },
  fs: { mkdir: () => Promise.resolve(), readFile: (path: string) => Promise.reject(new Error(`no file at ${path}`)) }
})

/** `process` as far as a start and the modules of the runtime read it while they are evaluated. */
export const tabProcess = (): unknown => ({
  version: 'v24.11.1', versions: { node: '24.11.1' }, argv: [], execPath: '/orivon/app/.orivon/toy', env: {}, platform: 'linux',
  nextTick: (call: (...given: unknown[]) => void, ...given: unknown[]) => { queueMicrotask(() => { call(...given) }) }
})

export async function until (what: string, ready: () => boolean): Promise<void> {
  for (let waited = 0; !ready(); waited += 5) {
    if (waited >= 10_000) throw new Error(`still waiting after ten seconds: ${what}`)
    await new Promise<void>((resolve) => { setTimeout(resolve, 5) })
  }
}

/**
 * Opens `html` in the held page with `files`, as the tab gives it `orivon` and `process`, runs `boot`, and answers the page once
 * `finished` says the app has done what the spec waits for; the boot's overlay, which it shows when the app stops before its first
 * window, fails the spec.
 */
export async function runPage (openPage: OpenPage, opened: Held[], given: { html: string, files: Record<string, string>, boot: string, manifest: unknown, runtime: string }, finished: (held: Held) => boolean): Promise<Held> {
  const files = { ...given.files, [given.runtime]: `${given.files[given.runtime] ?? ''}\n${MEMORY_FS}` }
  const held = await openPage({ html: given.html, files, url: 'http://site.test/index.html' })
  opened.push(held)
  held.global.orivon = tabOrivon(given.manifest, 'http://site.test')
  held.global.process = tabProcess()
  // The packages the runtime's modules are made of read Node's name for the global object.
  held.view.global = held.view
  held.view.eval(given.boot)
  held.parsed()
  held.loaded()
  /** What the boot shows over the page when the app stops before its first window. */
  const stopped = (): string | undefined => held.document.querySelector('[data-orivon-electron-overlay]')?.textContent ?? undefined
  await until('the page to finish, or the boot to say why it stopped', () => finished(held) || stopped() !== undefined)
  expect(stopped()).toBeUndefined()
  return held
}
