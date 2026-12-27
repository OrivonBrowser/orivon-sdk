// What `init` writes for the visitor page of a project it sets up: `gate.title`, `gate.description`, `gate.icon` and `gate.background` in
// orivon.json, the two pictures copied into `.orivon/visitor-page/`, and a .gitignore that keeps that folder (`init-ignore.ts`). The values
// are the project's own where it has them (`init-visitor-find.ts`), else the visitor page's: its icon, its background picture and its line. A
// key or a file already there is never written over, a bare mode word becomes `{ "mode": ... }`, and a project whose gate is off gets nothing.
// Every path of `init` that writes or completes orivon.json calls `inviteProject` once that file is there.
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { visitorBytes } from '../bundle/visitor.ts'
import { visitorDefaultLine } from '../bundle/visitor-core.ts'
import { PICTURE_EXTENSIONS, PICTURE_KEYS, extensionOf } from '../bundle/visitor-pictures.ts'
import type { PictureKey, Pictures } from '../bundle/visitor-pictures.ts'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Io } from '../main.ts'
import * as words from '../words.ts'
import { INVITE_FOLDER, keepInvite } from './init-ignore.ts'
import { findInvite } from './init-visitor-find.ts'

/** The visitor page's own pictures, which a project with none of its own gets. */
const DEFAULTS: Record<PictureKey, string> = { icon: 'default-icon.svg', background: 'default-background.svg' }
const TEXT_KEYS = ['title', 'description'] as const

/** A picture to write: from a file of the project, or the bytes of the visitor page's own. */
interface Write { to: string, from?: string, bytes?: Buffer }

/** What the visitor page shows of a project, as its completed `gate` names it. */
export type Invite = Pictures & { title?: string, description?: string }

interface Plan {
  gate: Invite
  /** The keys of `gate` added, in the order they are written. */
  added: string[]
  writes: Write[]
  projectText: string
}

export const indentOf = (text: string): string => /^([ \t]+)"/m.exec(text)?.[1] ?? '  '

function readJson (path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return undefined
  }
}

/** The picture of `key` already in the folder of the visitor page, by the name init gives it with any extension the page takes. */
const pictureThere = (root: string, key: PictureKey): string | undefined => PICTURE_EXTENSIONS.map((ext) => `${INVITE_FOLDER}/${key}.${ext}`).find((path) => existsSync(join(root, path)))

/** What init adds for the visitor page of the project at `root`, or undefined where its gate is off or orivon.json is no object. */
function planOf (root: string): Plan | undefined {
  const text = readFileSync(join(root, words.PROJECT_FILE), 'utf8')
  const raw = readJson(join(root, words.PROJECT_FILE))
  if (!isFields(raw)) return undefined
  const written = raw['gate']
  const gate: Fields | undefined = typeof written === 'string' ? { mode: written } : isFields(written) ? { ...written } : written === undefined ? {} : undefined
  if (gate === undefined || gate['mode'] === 'off') return undefined
  const pkg = readJson(join(root, 'package.json'))
  const found = findInvite(root, raw, isFields(pkg) ? pkg : {}, visitorDefaultLine())
  const added: string[] = []
  const writes: Write[] = []
  for (const key of TEXT_KEYS) {
    if (gate[key] !== undefined || found[key] === undefined) continue
    gate[key] = found[key]
    added.push(key)
  }
  for (const key of PICTURE_KEYS) {
    if (gate[key] !== undefined) continue
    const there = pictureThere(root, key)
    const own = key === 'icon' ? found.icon : undefined
    const to = there ?? `${INVITE_FOLDER}/${key}.${own === undefined ? 'svg' : extensionOf(own)}`
    if (there === undefined) writes.push(own === undefined ? { to, bytes: visitorBytes(DEFAULTS[key]) } : { to, from: join(root, own) })
    gate[key] = to
    added.push(key)
  }
  const next = 'gate' in raw ? Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, key === 'gate' ? gate : value])) : { ...raw, gate }
  return { gate: gate as Invite, added, writes, projectText: `${JSON.stringify(next, null, indentOf(text))}\n` }
}

/**
 * Completes the visitor page's part of the orivon.json in `root` (`dry` only names it) and says what it did; what the page then shows of the
 * project, or undefined where its gate is off. Throws where a file cannot be written, as the write of orivon.json itself does.
 */
export function inviteProject (root: string, io: Io, dry = false): Invite | undefined {
  const plan = planOf(root)
  if (plan === undefined) return undefined
  if (!dry && plan.added.length > 0) {
    for (const write of plan.writes) {
      const to = join(root, write.to)
      mkdirSync(dirname(to), { recursive: true })
      if (write.from !== undefined) copyFileSync(write.from, to, constants.COPYFILE_EXCL)
      else writeFileSync(to, write.bytes ?? '', { flag: 'wx' })
    }
    writeFileSync(join(root, words.PROJECT_FILE), plan.projectText)
  }
  if (plan.added.length > 0) io.out(words.initVisitorInvite(plan.added, plan.writes.length > 0 ? INVITE_FOLDER : undefined, dry))
  if (keepInvite(root, dry)) io.out(words.initVisitorIgnore(dry))
  return plan.gate
}
