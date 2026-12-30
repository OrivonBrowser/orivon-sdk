// Match rules: which signals (and, for a monitor, which messages) a connection asked for.

import type { Message } from '../wire/message.js'
import { isBusName, isInterfaceName, isMemberName, isObjectPath, parseSignature } from '../wire/signature.js'
import { stringArgs } from '../wire/values.js'

const TYPES: Record<string, number> = { method_call: 1, method_return: 2, error: 3, signal: 4 }
export const MAX_RULE = 1024

export interface Rule {
  text: string
  type?: number
  sender?: string
  interface?: string
  member?: string
  path?: string
  pathNamespace?: string
  destination?: string
  args: { index: number, value: string, kind: 'equal' | 'path' | 'namespace' }[]
}

/** key='value' pairs separated by commas; `'` closes and opens the quoting, `\'` outside quotes is a quote. */
function pairs (text: string): [string, string][] {
  const out: [string, string][] = []
  let at = 0
  while (at < text.length) {
    const equals = text.indexOf('=', at)
    if (equals < 0) throw new Error('a key without a value')
    const key = text.slice(at, equals).trim()
    let value = ''
    let quoted = false
    for (at = equals + 1; at < text.length; at++) {
      const c = text[at] as string
      if (quoted) {
        if (c === "'") quoted = false
        else value += c
      } else if (c === "'") quoted = true
      else if (c === '\\' && text[at + 1] === "'") { value += "'"; at++ }
      else if (c === ',') { at++; break }
      else value += c
    }
    if (quoted) throw new Error('a quote that is not closed')
    out.push([key, value])
  }
  return out
}

export function parseRule (text: string): Rule {
  if (text.length > MAX_RULE) throw new Error('rule too long')
  const rule: Rule = { text, args: [] }
  const seen = new Set<string>()
  for (const [key, value] of pairs(text)) {
    if (seen.has(key)) throw new Error(`key ${key} twice`)
    seen.add(key)
    const need = (ok: boolean): void => { if (!ok) throw new Error(`bad value for ${key}`) }
    if (key === 'type') { need(Object.hasOwn(TYPES, value)); rule.type = TYPES[value] as number }
    else if (key === 'sender') { need(isBusName(value)); rule.sender = value }
    else if (key === 'interface') { need(isInterfaceName(value)); rule.interface = value }
    else if (key === 'member') { need(isMemberName(value)); rule.member = value }
    else if (key === 'path') { need(isObjectPath(value)); rule.path = value }
    else if (key === 'path_namespace') { need(isObjectPath(value)); rule.pathNamespace = value }
    else if (key === 'destination') { need(isBusName(value)); rule.destination = value }
    else if (key === 'eavesdrop') need(value === 'true' || value === 'false')
    else if (key === 'arg0namespace') rule.args.push({ index: 0, value, kind: 'namespace' })
    else {
      const match = /^arg([0-9]|[1-5][0-9]|6[0-3])(path)?$/.exec(key)
      if (match === null) throw new Error(`unknown key ${key}`)
      rule.args.push({ index: Number(match[1]), value, kind: match[2] === undefined ? 'equal' : 'path' })
    }
  }
  if (rule.path !== undefined && rule.pathNamespace !== undefined) throw new Error('path and path_namespace together')
  return rule
}

/** The arguments a rule may look at, read once a message. */
export function argsOf (message: Message): () => readonly (string | undefined)[] {
  let values: readonly (string | undefined)[] | undefined
  return () => values ??= stringArgs(message.signature, message.body, message.little)
}

/** A message is held against every rule: its signature is read once. */
const signatures = new WeakMap<Message, ReturnType<typeof parseSignature>>()
function typesOf (message: Message): ReturnType<typeof parseSignature> {
  let types = signatures.get(message)
  if (types === undefined) signatures.set(message, types = parseSignature(message.signature))
  return types
}

/** `owner`: the unique name that owns a well-known one. */
export function matches (rule: Rule, message: Message, args: () => readonly (string | undefined)[], owner: (name: string) => string | undefined): boolean {
  if (rule.type !== undefined && rule.type !== message.type) return false
  if (rule.sender !== undefined && rule.sender !== message.sender && owner(rule.sender) !== message.sender) return false
  // A rule may name the receiver by either of its names, and so may the message.
  if (rule.destination !== undefined && rule.destination !== message.destination &&
    (message.destination === undefined || (owner(rule.destination) ?? rule.destination) !== (owner(message.destination) ?? message.destination))) return false
  if (rule.interface !== undefined && rule.interface !== message.interface) return false
  if (rule.member !== undefined && rule.member !== message.member) return false
  if (rule.path !== undefined && rule.path !== message.path) return false
  if (rule.pathNamespace !== undefined) {
    const path = message.path
    if (path === undefined || (path !== rule.pathNamespace && !path.startsWith(rule.pathNamespace === '/' ? '/' : `${rule.pathNamespace}/`))) return false
  }
  for (const { index, value, kind } of rule.args) {
    const arg = args()[index]
    // Only a path is ever compared as one.
    if (arg === undefined || (kind !== 'path' && typesOf(message)[index]?.code !== 's')) return false
    if (kind === 'equal') { if (arg !== value) return false }
    else if (kind === 'namespace') { if (arg !== value && !arg.startsWith(`${value}.`)) return false }
    else if (arg !== value && !(value.endsWith('/') && arg.startsWith(value)) && !(arg.endsWith('/') && value.startsWith(arg))) return false
  }
  return true
}
