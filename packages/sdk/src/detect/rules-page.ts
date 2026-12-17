// The rules that are not about the network: files, secrets, `orivon`'s functions, the camera, the microphone and the
// screen, the sites a `<webview>` shows, the schemes the site is offered, and the HID devices detection never declares.
import * as words from '../words.ts'
import type { ArgNote } from './args.ts'
import { declareList, declarePresent, eachUse, membersOf, optionsOf } from './rule.ts'
import type { Answer, NotesOf, PermissionRule } from './rule.ts'
import type { Use } from './types.ts'

const FS = new Set(['fs', 'fs/promises'])
const TRUNCATES = new Set(['truncate', 'truncateSync', 'ftruncate', 'ftruncateSync'])
const WRITES = new Set(['writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'write', 'writeSync'])
/** The smallest size a write or a truncate sets that is a decision about disk space. */
const SET_SIZE = 1024 * 1024
const SCHEME = /^[a-z][a-z0-9+.-]*$/
/** Schemes an address of the page's own `fetch` has that load without `orivon.fetch`. */
const PAGE_SCHEMES = new Set(['http', 'https', 'data', 'blob', 'about'])
const USER_MEDIA = new Set(['navigator.mediaDevices.getUserMedia', 'navigator.getUserMedia', 'navigator.webkitGetUserMedia'])

/** A use of the page's own files, which it reaches as `orivon.fs`: the object itself or one of its functions (`orivon.fs.readFile`). */
const orivonFs = (use: Use): boolean => use.module === 'orivon' && (use.member === 'fs' || (use.member?.startsWith('fs.') ?? false))

/** A use of fs that asks for it: in the project's own code its load, in a package a use of one of its functions, since a package often loads fs for code a page never runs; and a use of `orivon.fs`, which is the same permission. */
const fsUse = (use: Use): boolean => (FS.has(use.module) && (use.own || use.member !== null)) || orivonFs(use)

/**
 * `fs` for each file that asks for it, except a file whose every use of it is a call on a path the person picked in a dialog:
 * the pick is the permission, for that file alone.
 */
function readFs (uses: readonly Use[], notes: NotesOf): { use: Use, answer: Answer }[] {
  const byFile = new Map<string, Use[]>()
  for (const use of uses.filter(fsUse)) byFile.set(use.file, [...(byFile.get(use.file) ?? []), use])
  const found: { use: Use, answer: Answer }[] = []
  for (const inFile of byFile.values()) {
    const members = inFile.filter((use) => use.member !== null)
    const picked = members.length > 0 && members.every((use) => notes(use)?.[0]?.picked === true)
    if (!picked) found.push({ use: inFile[0] as Use, answer: { permission: 'fs', value: null } })
    for (const use of members.filter((one) => setsSize(one, notes(one) ?? []))) found.push({ use, answer: { kind: 'quota', text: words.WARN_QUOTA, path: 'fs.quotaBytes' } })
  }
  return found
}

/** Whether a call of fs writes a buffer, or sizes a file, with a size the code sets. */
function setsSize (use: Use, notes: readonly (ArgNote | null)[]): boolean {
  const member = use.member ?? ''
  if (TRUNCATES.has(member)) return typeof use.args[1] === 'number' && use.args[1] >= SET_SIZE
  return WRITES.has(member) && notes.some((note) => (note?.size ?? 0) >= SET_SIZE)
}

/** The scheme an address starts with, lower-cased, from the address or the text a built one starts with. */
function schemeOf (value: unknown, note: ArgNote | null | undefined): string | undefined {
  const text = typeof value === 'string' ? value : note?.head
  return /^([a-z][a-z0-9+.-]*):/i.exec(text ?? '')?.[1]?.toLowerCase()
}

/** The origin a `<webview>` shows: its `src`, or the text a built one starts with when that holds the whole origin. */
function embedded (use: Use, notes: readonly (ArgNote | null)[]): Answer[] {
  const [src] = use.args
  const head = notes[0]?.head
  const text = typeof src === 'string' ? src : head !== undefined ? /^https?:\/\/[^/?#]+[/?#]/i.exec(head)?.[0] : undefined
  if (text === undefined) return [{ kind: 'webview', text: words.WARN_WEBVIEW, path: 'web.embed' }]
  if (!/^https?:/i.test(text) || !URL.canParse(text)) return []
  return [{ permission: 'web.embed', value: new URL(text).origin }]
}

/** The camera and the microphone a `getUserMedia` asks for: each its constraints do not leave out, both when they are not written. */
function userMedia (use: Use): Answer[] {
  if (use.args.length === 0) return []
  const constraints = optionsOf(use.args[0])
  const asks = (key: string): boolean => constraints === undefined || (key in constraints && constraints[key] !== false)
  return [['video', 'media.camera'], ['audio', 'media.microphone']].filter(([key]) => asks(key as string)).map(([, permission]) => ({ permission: permission as string, value: null }))
}

const present = (permission: string) => (): Answer[] => [{ permission, value: null }]

export const PAGE_RULES: readonly PermissionRule[] = [
  {
    permission: 'fs',
    detected: 'always',
    read: readFs,
    declare: declarePresent({})
  },
  {
    permission: 'secrets',
    detected: 'always',
    read: eachUse((use) => use.module === 'electron' && /^safeStorage(?:\.|$)/.test(use.member ?? ''), present('secrets')),
    declare: declarePresent({})
  },
  {
    permission: 'fetch',
    detected: 'always',
    read: eachUse((use) => membersOf('orivon', 'fetch')(use) || membersOf('web', 'fetch')(use), (use, notes) => {
      const scheme = schemeOf(use.args[0], notes[0])
      return use.module === 'orivon' || (scheme !== undefined && !PAGE_SCHEMES.has(scheme)) ? [{ permission: 'fetch', value: null }] : []
    }),
    declare: declarePresent({})
  },
  {
    permission: 'web.embed',
    detected: 'when-written',
    read: eachUse(membersOf('web', 'webview'), embedded),
    declare: declareList('web.embed.origins')
  },
  {
    permission: 'media',
    detected: 'always',
    read: eachUse((use) => (use.module === 'web' && (USER_MEDIA.has(use.member ?? '') || use.member === 'navigator.mediaDevices.getDisplayMedia')) ||
      (use.module === 'electron' && /^desktopCapturer(?:\.|$)/.test(use.member ?? '')), (use) => (USER_MEDIA.has(use.member ?? '') ? userMedia(use) : [{ permission: 'media.screen', value: null }])),
    declare: declarePresent(true)
  },
  {
    permission: 'integrations',
    detected: 'always',
    read: eachUse(membersOf('orivon', 'getStandards'), present('integrations.list')),
    declare: declarePresent(true)
  },
  {
    permission: 'devices',
    detected: 'never',
    read: () => [],
    declare: () => ({})
  },
  {
    permission: 'protocols',
    detected: 'when-written',
    read: eachUse(membersOf('electron', 'app.setAsDefaultProtocolClient'), (use) => {
      const scheme = typeof use.args[0] === 'string' ? use.args[0].toLowerCase() : undefined
      return scheme !== undefined && SCHEME.test(scheme) ? [{ permission: 'protocols', value: scheme }] : []
    }),
    declare: declareList('protocols')
  }
]
