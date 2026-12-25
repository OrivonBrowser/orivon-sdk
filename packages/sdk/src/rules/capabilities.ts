// `capabilities` of the manifest: an object, with no key the targeted Orivon's manifest reader would refuse. The browser
// refuses the whole manifest for one unknown key at any level of it, since every key there asks for an authority, so each
// level is held to the keys the compatibility table recorded for it. A key's value is not checked here, only that the key is known;
// the values it checks are a `"*"` in a list of ports a site listens or binds on and a `*` in a host of a connect or a send, which the browser
// refuses the manifest for: a host takes `*` alone and `*.` before a domain (`rules/host-pattern.ts`), and nothing else.
// An integration's own `capabilities` is the same member, read by the same reader, and then held to its type's rule
// (`readIntegrationCapabilities`): a type the browser keeps off the network declares no member that reaches one, an account has the
// camera and no microphone or screen, and a library has no grants at all.
import { nameOf } from '../compat.ts'
import type { CapabilityLevel } from '../compat.ts'
import { hint, isFields, problem } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import type { JsonPath } from '../json-position.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import { capabilityValues } from './capability-values.ts'
import type { Context, EntryContext } from './context.ts'
import { hostSpecOf, parsePattern } from './host-pattern.ts'
import type { HostSpec } from './host-pattern.ts'

function keysOf (value: unknown, level: CapabilityLevel, path: string, target: string): Finding[] {
  if (!isFields(value)) return []
  return Object.keys(value).flatMap((key): Finding[] => {
    const at = `${path}.${key}`
    if (!level.keys.includes(key)) return [problem(MANIFEST_PATH, words.capabilityKeyUnknown(at, level.keys, target))]
    const below = level.below?.[key]
    return below === undefined ? [] : levelOf(value[key], below, at, target)
  })
}

/** A level whose value is a list of objects holds each entry to the keys; any other holds the one object. */
function levelOf (value: unknown, level: CapabilityLevel, path: string, target: string): Finding[] {
  if (level.list !== true) return keysOf(value, level, path, target)
  return Array.isArray(value) ? value.flatMap((entry: unknown, index) => keysOf(entry, level, `${path}[${String(index)}]`, target)) : []
}

/** The lists of ports a site listens or binds on: the keys that lead to each from `capabilities`, and what the use is called. */
const PORT_LISTS: readonly { path: readonly string[], kind: 'listen' | 'bind' }[] = [
  { path: ['net', 'tcp', 'listen'], kind: 'listen' },
  { path: ['net', 'udp', 'bind'], kind: 'bind' }
]

/** Each `"*"` in the lists of ports a site listens or binds on, which only a port or a range may name: the browser refuses the whole manifest for one. */
function portWildcards (capabilities: Fields, place: (path: JsonPath) => string): Finding[] {
  return PORT_LISTS.flatMap(({ path, kind }) => {
    const scopes = path.reduce<unknown>((node, key) => (isFields(node) ? node[key] : undefined), capabilities)
    if (!isFields(scopes)) return []
    return ['local', 'network'].flatMap((reach) => {
      const list = scopes[reach]
      if (!Array.isArray(list)) return []
      return list.flatMap((item: unknown, index): Finding[] => item === '*'
        ? [problem(place(['capabilities', ...path, reach, index]), words.bindPortWildcard(`capabilities.${[...path, reach].join('.')}[${String(index)}]`, kind))]
        : [])
    })
  })
}

/** The lists of `host:port` patterns, each as the keys that lead to it from `capabilities`. */
const HOST_LISTS: readonly (readonly string[])[] = [['net', 'https', 'connect'], ['net', 'tcp', 'connect'], ['net', 'udp', 'send']]

/** The words for a host that writes `*` where only `*` alone, or `*.` before a domain, may stand, each with what to write instead. */
function hostRefusal (at: string, pattern: string, parsed: { host: string, port: string }, spec: HostSpec): string | undefined {
  if (spec.kind !== 'refused') return undefined
  switch (spec.why) {
    case 'star-misplaced': return words.hostStarMisplaced(at, pattern, `*.${spec.rest === '' ? 'example.com' : spec.rest}:${parsed.port}`)
    case 'public-suffix': return words.hostPublicSuffix(at, pattern, spec.rest, `*.example.${spec.rest}:${parsed.port}`)
    case 'address': return words.hostAddressAfterStar(at, pattern, spec.rest, parsed.port)
    case 'one-label': return words.hostOneLabelAfterStar(at, pattern, spec.rest)
    case 'not-a-name': return words.hostNotANameAfterStar(at, pattern, spec.rest)
  }
}

/** Each host of a connect or a send that writes `*` where the browser refuses the whole manifest for it. */
function hostWildcards (capabilities: Fields, place: (path: JsonPath) => string): Finding[] {
  return HOST_LISTS.flatMap((path) => {
    const list = path.reduce<unknown>((node, key) => (isFields(node) ? node[key] : undefined), capabilities)
    if (!Array.isArray(list)) return []
    return list.flatMap((item: unknown, index): Finding[] => {
      const parsed = typeof item === 'string' ? parsePattern(item) : undefined
      if (typeof item !== 'string' || parsed === undefined) return []
      const what = hostRefusal(`capabilities.${path.join('.')}[${String(index)}]`, item, parsed, hostSpecOf(parsed.host))
      return what === undefined ? [] : [problem(place(['capabilities', ...path, index]), what)]
    })
  })
}

/** Each value of `capabilities` of a shape the browser refuses the whole manifest for. */
export const capabilityValuesRule = (ctx: Context): Finding[] => capabilityValues(ctx.manifest['capabilities'], 'capabilities', ['capabilities'], ctx.place ?? (() => MANIFEST_PATH))

/** The keys of `capabilities` the targeted Orivon reads, each `"*"` where a listen or a bind takes ports and each `*` a host may not write, whether or not the keys were recorded. */
export function capabilitiesRule (ctx: Context): Finding[] {
  const capabilities = ctx.manifest['capabilities']
  if (capabilities === undefined) return []
  if (!isFields(capabilities)) return [problem(MANIFEST_PATH, words.capabilitiesNotObject(capabilities))]
  const shape = ctx.target.capabilitiesShape
  const keys = shape === undefined
    ? (Object.keys(capabilities).length === 0 ? [] : [hint(MANIFEST_PATH, words.capabilityKeysNotRecorded(nameOf(ctx.target)))])
    : keysOf(capabilities, shape, 'capabilities', nameOf(ctx.target))
  const place = ctx.place ?? (() => MANIFEST_PATH)
  return [...keys, ...portWildcards(capabilities, place), ...hostWildcards(capabilities, place)]
}

/** What the browser refuses of the type's grants: a library's, and an account's media or a network-free type's network member. */
function typeFindings (ec: EntryContext, capabilities: Record<string, unknown>, rule: { networkFreeTypes: string[], networkCapabilities: string[] }): Finding[] {
  const field = `${ec.at}.capabilities`
  const type = ec.type ?? ''
  const network = rule.networkFreeTypes.includes(type) ? rule.networkCapabilities.find((member) => capabilities[member] !== undefined) : undefined
  if (network !== undefined) return [problem(MANIFEST_PATH, words.networkMemberRefused(field, network, type, rule.networkCapabilities))]
  const media = capabilities['media']
  if (type === 'account' && isFields(media) && (media['microphone'] !== undefined || media['screen'] !== undefined)) return [problem(MANIFEST_PATH, words.accountMediaRefused(field))]
  return []
}

/** An integration's `capabilities`, and a library's grants, as the browser reads them; nothing against an Orivon whose integrations have no capabilities of their own. */
export function entryCapabilitiesRule (ec: EntryContext): Finding[] {
  const rule = ec.ctx.target.integrationCapabilitiesRule
  if (rule === undefined) return []
  const { raw } = ec
  if (ec.type === 'library' && (raw['uses'] !== undefined || raw['capabilities'] !== undefined || raw['background'] !== undefined)) return [problem(MANIFEST_PATH, words.libraryHasNoGrants(ec.at))]
  const capabilities = raw['capabilities']
  if (capabilities === undefined) return []
  const field = `${ec.at}.capabilities`
  if (!isFields(capabilities)) return [problem(MANIFEST_PATH, words.capabilitiesNotObject(capabilities, field))]
  const shape = ec.ctx.target.capabilitiesShape
  const keys = shape === undefined ? [] : keysOf(capabilities, shape, field, nameOf(ec.ctx.target))
  const values = capabilityValues(capabilities, field, ['integrations', Number(ec.at.replace(/\D/g, '')), 'capabilities'], ec.ctx.place ?? (() => MANIFEST_PATH))
  return keys.length > 0 || values.length > 0 ? [...keys, ...values] : typeFindings(ec, capabilities, rule)
}
