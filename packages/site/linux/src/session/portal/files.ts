// org.freedesktop.portal.FileChooser, on the browser's own pickers. What the person chose is a file of the program.

import { invalidArgs } from '../bus/errors.js'
import type { Call, Iface } from '../bus/object.js'
import type { FileFilter, SessionHost } from '../host.js'
import { Variant, type Value } from '../wire/values.js'
import { CANCELLED, option, SUCCESS, type Options, type Outcome, type Requests } from './request.js'
import { fileUri } from './uri.js'

/** A filter as the portal writes it: `(name, [(kind, pattern)])`, kind 0 a glob, 1 a MIME type. */
type Raw = [string, [number, string][]]

const FILTER = '(sa(us))'

// xdg-desktop-portal answers with `uris` whatever the code; GTK reads it without looking and ends with SIGSEGV.
const NONE: ReadonlyMap<Value, Value> = new Map([['uris', new Variant('as', [])]])

/** The extensions of globs such as `*.png` and `*.[Pp][Nn][Gg]`; MIME types and other globs allow any file. */
export function filterOf ([name, patterns]: Raw): FileFilter {
  const extensions = new Set<string>()
  for (const [kind, pattern] of patterns) {
    const glob = pattern.replace(/\[([^\]])([^\]])\]/g, (all, a: string, b: string) => a.toLowerCase() === b.toLowerCase() ? a.toLowerCase() : all)
    const found = kind === 0 ? /^\*\.([A-Za-z0-9]{1,16})$/.exec(glob) : null
    if (found === null) return { name, extensions: [] }
    extensions.add((found[1] as string).toLowerCase())
  }
  return { name, extensions: [...extensions] }
}

interface Filtered { filters: FileFilter[], current: Value | undefined }

function filtered (options: Options): Filtered {
  const raw = (option(options, 'filters', `a${FILTER}`) as Raw[] | undefined ?? []).slice(0, 64)
  const current = option(options, 'current_filter', FILTER) as Raw | undefined
  const listed = current === undefined ? raw : [current, ...raw.filter((f) => f[0] !== current[0])]
  return { filters: listed.map(filterOf), current: (current ?? raw[0]) as Value | undefined }
}

/** `current_name` or the last part of `current_file`, which is bytes ended by a zero. */
function suggested (options: Options): string {
  const name = option(options, 'current_name', 's') as string | undefined
  if (name !== undefined) return name
  const file = option(options, 'current_file', 'ay') as Uint8Array | undefined
  return file === undefined ? '' : new TextDecoder().decode(file).replace(/\0.*$/, '').split('/').pop() ?? ''
}

/** A choice as the portal writes it: `(id, label, [(id, label)], initial)`, an empty list for a yes or no. */
type Choice = [string, string, [string, string][], string]

/** What each choice is when nobody changes it, which is what the answer holds: the browser's picker shows none. */
export function choicesOf (options: Options): [string, string][] | undefined {
  const raw = option(options, 'choices', 'a(ssa(ss)s)') as Choice[] | undefined
  return raw?.slice(0, 64).map(([id, , values, initial]) => [id, initial !== '' ? initial : values[0]?.[0] ?? 'false'])
}

function chosen (paths: readonly string[] | undefined, current: Value | undefined, choices?: [string, string][]): Outcome {
  if (paths === undefined || paths.length === 0) return { response: CANCELLED }
  const results = new Map<Value, Value>([['uris', new Variant('as', paths.map(fileUri))]])
  if (current !== undefined) results.set('current_filter', new Variant(FILTER, current))
  if (choices !== undefined) results.set('choices', new Variant('a(ss)', choices))
  return { response: SUCCESS, results }
}

export function fileChooser (requests: Requests, host: SessionHost, programOf: (unique: string) => number, report: (line: string) => void): Iface {
  let said = false
  const choicesGiven = (options: Options): [string, string][] | undefined => {
    const choices = choicesOf(options)
    if (choices !== undefined && choices.length > 0 && !said) {
      said = true
      report('portal: FileChooser choices: the browser\'s file picker shows none, the program gets its own defaults')
    }
    return choices
  }
  // One picker at a time: the browser shows no second one over the first.
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = async <T>(signal: AbortSignal, run: () => Promise<T>): Promise<T | undefined> => {
    const next = last.then(async () => signal.aborted ? undefined : await run())
    last = next.catch(() => {})
    return await next
  }
  const methodFor = (start: (call: Call, title: string, options: Options) => (signal: AbortSignal) => Promise<Outcome>) => ({
    in: 'ssa{sv}', out: 'o',
    run: (call: Call): Value[] => {
      const [, title, options] = call.args as [string, string, Options]
      return [requests.begin(call, options, start(call, title.slice(0, 256), options), false, NONE)]
    }
  })
  return {
    name: 'org.freedesktop.portal.FileChooser',
    properties: { version: { signature: 'u', get: () => 3 } },
    methods: {
      OpenFile: methodFor((call, title, options) => {
        const { filters, current } = filtered(options)
        const request = { title, multiple: option(options, 'multiple', 'b') === true, directory: option(options, 'directory', 'b') === true, filters }
        const choices = choicesGiven(options)
        return async (signal) => chosen(await inTurn(signal, async () => await host.openFiles(request, signal, programOf(call.sender))), current, choices)
      }),
      SaveFile: methodFor((call, title, options) => {
        const { filters, current } = filtered(options)
        const request = { title, name: suggested(options), filters }
        const choices = choicesGiven(options)
        return async (signal) => {
          const path = await inTurn(signal, async () => await host.saveFile(request, signal, programOf(call.sender)))
          return chosen(path === undefined ? undefined : [path], current, choices)
        }
      }),
      SaveFiles: methodFor((call, title, options) => {
        const files = option(options, 'files', 'aay') as Uint8Array[] | undefined ?? []
        if (files.length > 256) throw invalidArgs('files holds more than 256 names')
        const names = files.map((bytes) => new TextDecoder().decode(bytes).replace(/\0.*$/, ''))
        if (names.some((name) => name === '' || name === '.' || name === '..' || name.includes('/'))) throw invalidArgs('files holds a name with a path in it')
        const choices = choicesGiven(options)
        return async (signal) => chosen(await inTurn(signal, async () => await host.saveFiles({ title, names }, signal, programOf(call.sender))), undefined, choices)
      })
    }
  }
}
