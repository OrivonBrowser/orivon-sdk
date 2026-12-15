// What the rows of the pages that say what the shim does read of it: a row of its `support.json` (the table the pages show is
// generated from it), and a file of its source imported by its path, as the held page and the packed-files support are. A shim
// that lacks the file skips the row, naming it.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect } from 'vitest'
import type { SupportRow } from '../src/report/support-table.ts'
import { shimRoot } from '../src/shim-location.ts'
import { shimSupport, withShim } from './docs-pages-checks.ts'
import type { Body } from './docs-pages-support.ts'

/** The rows of `module` in the shim's `support.json` that name `member`; throws when it has none. */
export function shimRowsOf (module: string, member: string): SupportRow[] {
  const rows = shimSupport().modules.filter((entry) => entry.name === module).flatMap((entry) => entry.rows.filter((row) => row.members.includes(member)))
  if (rows.length === 0) throw new Error(`the shim's support.json has no row for ${module}.${member}`)
  return rows
}

/**
 * The body of a row that reads what the shim's `support.json` says of `module.member`: its level, and that its note (the words the
 * table shows) holds each phrase of `phrases`. The shim's own tests hold what the note says; this row holds the page to the note.
 */
export function shimSays (module: string, member: string, level: string, phrases: readonly string[]): Body {
  return withShim('support.json', () => {
    const [row] = shimRowsOf(module, member)
    expect(row?.level, `${module}.${member}`).toBe(level)
    for (const phrase of phrases) expect(row?.note, `${module}.${member} says ${phrase}`).toContain(phrase)
  })
}

/** The file `file` of the shim's source, which a row imports. */
export const shimFile = (file: string): string => join(shimRoot(), file)

/** The body of a row that imports the file `file` of the shim's source, skipped, naming it, when the shim has none. */
export function withShimSource (file: string, body: (module: Record<string, unknown>) => unknown): Body {
  return async (context) => {
    if (!existsSync(shimFile(file))) context.skip(`the shim at ${shimRoot()} has no ${file}: set ORIVON_SHIM_ROOT to a checkout of the shim that has it`)
    return await body(await import(pathToFileURL(shimFile(file)).href) as Record<string, unknown>)
  }
}

/** The members of the shim's IPC bus a row drives: `busWithTab` of the shim's own test support, the tab's `webContents` joined to a bus. */
export interface Bus {
  tasks: { drain: () => Promise<void> }
  bus: { ipcMain: { handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => void, on: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) => void } }
  tab: { send: (channel: string, ...args: unknown[]) => void, ipcRenderer: { invoke: (channel: string, ...args: unknown[]) => Promise<unknown>, send: (channel: string, ...args: unknown[]) => void } }
}

/** The shim's file that holds `busWithTab`. */
export const IPC_BUS = 'src/shim-electron/tests/support/ipc-contents.ts'

/** A bus with the tab joined, from the module `withShimSource(IPC_BUS, ...)` gave. */
export const busOf = (module: Record<string, unknown>): Bus => (module['busWithTab'] as () => Bus)()

/** An object of a class the platform makes, as a DOM node is in a browser: its prototype's `constructor` is the engine's own code, which main has no class to decode. */
export const platformObject = (): object => Object.assign(Object.create({ constructor: function Node () {}.bind(null) }) as object, { size: 0 })

export class Point {
  x = 1
  y = 2
  norm (): number { return Math.hypot(this.x, this.y) }
}

/**
 * What the shim's IPC bus makes of what a page sends main: an instance of a class arrives as a plain object of its own data, a `Buffer`
 * as a `Uint8Array`, and a function, a promise or an object of the platform throws `notCloned` at the send, with nothing delivered; the
 * same values sent by main with `webContents.send` throw `notSerialized`.
 */
export async function expectIpcCopy (module: Record<string, unknown>, notCloned: string, notSerialized: string): Promise<void> {
  const { tasks, bus, tab } = busOf(module)
  const heard: unknown[][] = []
  bus.ipcMain.on('send', (_event, ...args) => { heard.push(args) })
  const point = new Point()
  tab.ipcRenderer.send('send', point, Buffer.from('ab'))
  await tasks.drain()
  const [copy, bytes] = heard[0] as [Record<string, unknown>, Uint8Array]
  expect(copy).not.toBe(point)
  expect(Object.getPrototypeOf(copy)).toBe(Object.prototype)
  expect(copy).toEqual({ x: 1, y: 2 })
  expect('norm' in copy).toBe(false)
  expect(Object.getPrototypeOf(bytes)).toBe(Uint8Array.prototype)
  expect(Array.from(bytes)).toEqual([97, 98])
  for (const make of [() => () => undefined, () => Promise.resolve(1), platformObject]) {
    expect(() => { tab.ipcRenderer.send('send', 1, make()) }).toThrow(notCloned)
    expect(() => { tab.send('send', 1, make()) }).toThrow(notSerialized)
  }
  await tasks.drain()
  expect(heard).toHaveLength(1)
}
