// `capabilities` of the manifest: an object, with no key the targeted Orivon's manifest reader would refuse. The browser
// refuses the whole manifest for one unknown key at any level of it, since every key there asks for an authority, so each
// level is held to the keys the compatibility table recorded for it. A key's value is not checked here, only that the key is known.
import { nameOf } from '../compat.ts'
import type { CapabilityLevel } from '../compat.ts'
import { hint, isFields, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'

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

export function capabilitiesRule (ctx: Context): Finding[] {
  const capabilities = ctx.manifest['capabilities']
  if (capabilities === undefined) return []
  if (!isFields(capabilities)) return [problem(MANIFEST_PATH, words.capabilitiesNotObject(capabilities))]
  const shape = ctx.target.capabilitiesShape
  if (shape === undefined) return Object.keys(capabilities).length === 0 ? [] : [hint(MANIFEST_PATH, words.capabilityKeysNotRecorded(nameOf(ctx.target)))]
  return keysOf(capabilities, shape, 'capabilities', nameOf(ctx.target))
}
