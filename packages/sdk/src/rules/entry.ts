// The rules every integration shares, whatever its type: its id and name, the files it names, the hash of its module,
// its icon, the codes it uses and its two switches.
import { parseStandardCode } from 'orivon-standards'
import { integrationLimit } from '../compat.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { hashedFileKey, moduleHash } from '../module-hash.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import { definitionRule } from './codes.ts'
import type { EntryContext } from './context.ts'
import { pathFindings } from './paths.ts'

const ID = /^[a-z][a-z0-9-]*$/
const SHA256_HEX = /^[0-9a-f]{64}$/
/** Members that name a file of the folder, by what the contracts' comments say of them: a path in the site's bundle. */
const PATH_FIELDS = ['entry', 'module', 'panel', 'icon', 'picture', 'runner', 'crx']
const USE_KEYS = ['code', 'optional', 'why']

export function idRule (ec: EntryContext, seen: Set<string>): Finding[] {
  const id = ec.raw['id']
  if (id === undefined) return []
  const max = integrationLimit(ec.ctx.target, 'idLength')
  if (typeof id !== 'string' || !ID.test(id) || (max !== undefined && id.length > max)) return [problem(MANIFEST_PATH, words.idGrammar(ec.at, max, id))]
  if (seen.has(id)) return [problem(MANIFEST_PATH, words.idRepeats(ec.at, id))]
  seen.add(id)
  return []
}

export function nameRule (ec: EntryContext): Finding[] {
  const name = ec.raw['name']
  if (name === undefined) return []
  if (typeof name !== 'string') return [problem(MANIFEST_PATH, words.mustBeString(`${ec.at}.name`, name))]
  const max = integrationLimit(ec.ctx.target, 'nameLength')
  if (name.trim() === '') return [problem(MANIFEST_PATH, words.nameEmpty(name))]
  return max !== undefined && name.length > max ? [problem(MANIFEST_PATH, words.nameTooLong(ec.at, name.length, max))] : []
}

export function pathsRule (ec: EntryContext): Finding[] {
  return PATH_FIELDS.flatMap((key) => (ec.raw[key] === undefined ? [] : pathFindings(ec.ctx.site, `${ec.at}.${key}`, ec.raw[key])))
}

/** The hash is of the module (of the `.crx` for an extension): 64 digits, present with its file, and equal to the file's SHA-256. */
export function hashRule (ec: EntryContext): Finding[] {
  const { at, raw } = ec
  const file = hashedFileKey(ec.type)
  const hash = raw['hash']
  const path = raw[file]
  const found: Finding[] = []
  if (hash !== undefined && (typeof hash !== 'string' || !SHA256_HEX.test(hash))) found.push(problem(MANIFEST_PATH, words.hashFormat(at, 'hash', hash)))
  if (ec.type !== 'extension') {
    if (path !== undefined && hash === undefined) found.push(problem(MANIFEST_PATH, words.moduleNeedsHash(at, file)))
    if (path === undefined && hash !== undefined) found.push(problem(MANIFEST_PATH, words.hashNeedsModule(at, file)))
    if (raw['hosting'] === 'component' && path === undefined) found.push(problem(MANIFEST_PATH, words.componentNeedsModule(at)))
    if (raw['export'] !== undefined && path === undefined) found.push(problem(MANIFEST_PATH, words.exportNeedsModule(at)))
  }
  if (typeof path === 'string' && typeof hash === 'string' && SHA256_HEX.test(hash)) {
    const bytes = ec.ctx.site.read(path)
    const actual = bytes === undefined ? undefined : moduleHash(bytes)
    if (actual !== undefined && actual !== hash) found.push(problem(MANIFEST_PATH, words.hashDiffers(at, path, actual)))
  }
  return found
}

/** Read part by part: one expression over all of them takes time that doubles with each comment. */
function isSvg (bytes: Buffer): boolean {
  let head = bytes.subarray(0, 2048).toString('utf8').replace(/^\uFEFF/, '').trimStart()
  const past = (end: string, from: number): boolean => {
    const at = head.indexOf(end, from)
    if (at !== -1) head = head.slice(at + end.length).trimStart()
    return at !== -1
  }
  if (/^<\?xml/i.test(head) && !past('?>', 5)) return false
  while (head.startsWith('<!--')) if (!past('-->', 4)) return false
  if (/^<!DOCTYPE/i.test(head) && !past('>', 9)) return false
  return /^<svg[\s>]/i.test(head)
}

/** Whether the first bytes say PNG, WebP, ICO or SVG, the images the browser draws beside an integration's name. */
export function isDrawableImage (bytes: Buffer): boolean {
  const startsWith = (...values: number[]): boolean => values.every((value, index) => bytes[index] === value)
  const png = startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
  const webp = startsWith(0x52, 0x49, 0x46, 0x46) && bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  const ico = startsWith(0x00, 0x00, 0x01, 0x00)
  return png || webp || ico || isSvg(bytes)
}

export function iconRule (ec: EntryContext): Finding[] {
  const icon = ec.raw['icon']
  const bytes = typeof icon === 'string' ? ec.ctx.site.read(icon) : undefined
  if (bytes === undefined) return []
  const max = integrationLimit(ec.ctx.target, 'iconBytes')
  const found: Finding[] = []
  if (max !== undefined && bytes.length > max) found.push(problem(MANIFEST_PATH, words.iconTooBig(ec.at, bytes.length, max)))
  if (!isDrawableImage(bytes)) found.push(problem(MANIFEST_PATH, words.iconNotImage(ec.at)))
  return found
}

/** Each use is an object of `code`, `optional` and `why`, a code that parses and is defined, once. */
export function usesRule (ec: EntryContext): Finding[] {
  const uses = ec.raw['uses']
  if (uses === undefined) return []
  const field = `${ec.at}.uses`
  if (!Array.isArray(uses)) return [problem(MANIFEST_PATH, words.mustBeArray(field, uses))]
  if (uses.length === 0) return [problem(MANIFEST_PATH, words.mustNotBeEmpty(field))]
  const seen = new Set<string>()
  return uses.flatMap((use: unknown, index): Finding[] => {
    const at = `${field}[${String(index)}]`
    if (typeof use !== 'object' || use === null || Array.isArray(use)) return [problem(MANIFEST_PATH, words.usesNotObject(at, use))]
    const record = use as Record<string, unknown>
    const found = Object.keys(record).filter((key) => !USE_KEYS.includes(key)).map((key) => problem(MANIFEST_PATH, words.unknownField(at, key)))
    const code = record['code']
    if (code === undefined) found.push(problem(MANIFEST_PATH, words.required(`${at}.code`)))
    else found.push(...definitionRule(ec.ctx, `${at}.code`, code))
    if (typeof code === 'string' && parseStandardCode(code) !== null) {
      if (seen.has(code)) found.push(problem(MANIFEST_PATH, words.usesRepeats(at, code)))
      seen.add(code)
    }
    if (record['optional'] !== undefined && typeof record['optional'] !== 'boolean') found.push(problem(MANIFEST_PATH, words.mustBeBoolean(`${at}.optional`, record['optional'])))
    const why = record['why']
    if (typeof why !== 'string' || why.trim() === '') found.push(problem(MANIFEST_PATH, words.usesWhy(at, why)))
    return found
  })
}

/** `onTheFly` is true or false; `background` is true when it is there at all. */
export function flagsRule (ec: EntryContext): Finding[] {
  const found: Finding[] = []
  const onTheFly = ec.raw['onTheFly']
  const background = ec.raw['background']
  if (onTheFly !== undefined && typeof onTheFly !== 'boolean') found.push(problem(MANIFEST_PATH, words.mustBeBoolean(`${ec.at}.onTheFly`, onTheFly)))
  if (background !== undefined && background !== true) found.push(problem(MANIFEST_PATH, words.mustBeTrue(`${ec.at}.background`, background)))
  return found
}
