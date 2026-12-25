import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { integrationLimit } from '../src/compat.ts'
import { problem, warning } from '../src/findings.ts'
import { flagsRule, hashRule, iconRule, idRule, isDrawableImage, nameRule, pathsRule, usesRule } from '../src/rules/entry.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { REAL, withEntry } from './support.ts'

const bad = (what: string): ReturnType<typeof problem>[] => [problem(MANIFEST_PATH, what)]
const AT = 'integrations[0]'
const sha = (content: string): string => createHash('sha256').update(content).digest('hex')
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

describe('the good entry', () => {
  it('passes every rule an entry shares', () => {
    const ec = withEntry(() => undefined)
    for (const rule of [(): ReturnType<typeof idRule> => idRule(ec, new Set()), nameRule, pathsRule, hashRule, iconRule, usesRule, flagsRule]) expect(typeof rule === 'function' ? rule(ec) : []).toEqual([])
  })
})

describe('idRule', () => {
  const idFindings = (id: unknown, seen = new Set<string>()): ReturnType<typeof idRule> => idRule(withEntry((entry) => { entry['id'] = id }), seen)
  const idLength = integrationLimit(REAL, 'idLength')

  it('wants lower-case letters, digits and hyphens, starting with a letter, within the length of the table', () => {
    expect(idFindings('a-1')).toEqual([])
    for (const id of ['1abc', 'Abc', 'a_b', '-a', '', 'a'.repeat((idLength ?? 0) + 1), 4]) expect(idFindings(id), String(id)).toEqual(bad(words.idGrammar(AT, idLength, id)))
  })

  it('refuses an id an earlier entry has', () => {
    expect(idFindings('a', new Set(['a']))).toEqual(bad(words.idRepeats(AT, 'a')))
  })
})

describe('nameRule', () => {
  it('wants text of at most nameLength characters with something visible in it', () => {
    const max = integrationLimit(REAL, 'nameLength') ?? 0
    const nameFindings = (name: unknown): ReturnType<typeof nameRule> => nameRule(withEntry((entry) => { entry['name'] = name }))
    expect(nameFindings('x'.repeat(max))).toEqual([])
    expect(nameFindings('x'.repeat(max + 1))).toEqual(bad(words.nameTooLong(AT, max + 1, max)))
    expect(nameFindings(' ')).toEqual(bad(words.nameEmpty(' ')))
    expect(nameFindings(2)).toEqual(bad(words.mustBeString(`${AT}.name`, 2)))
  })
})

describe('pathsRule', () => {
  it('holds entry, module, panel, icon, picture, runner and crx to files of the folder, written as safe relative paths', () => {
    for (const key of ['entry', 'module', 'panel', 'icon', 'picture', 'runner', 'crx']) {
      expect(pathsRule(withEntry((entry) => { entry[key] = 'gone.js' })), key).toEqual(bad(words.notAFile(`${AT}.${key}`, 'gone.js')))
    }
    expect(pathsRule(withEntry((entry) => { entry['entry'] = '/resolver.js' }))).toEqual(bad(words.pathNotRelative(`${AT}.entry`, '/resolver.js')))
    expect(pathsRule(withEntry((entry) => { entry['module'] = 'a\\b.wasm' }))).toEqual(bad(words.pathUnsafe(`${AT}.module`, 'a\\b.wasm')))
    expect(pathsRule(withEntry((entry) => { entry['panel'] = 'sub/../resolver.js' }))).toEqual(bad(words.pathUnsafe(`${AT}.panel`, 'sub/../resolver.js')))
    expect(pathsRule(withEntry((entry) => { entry['icon'] = 'data:image/png;base64,AAAA' }))).toEqual(bad(words.pathIsUrl(`${AT}.icon`, 'data:image/png;base64,AAAA')))
    expect(pathsRule(withEntry((entry) => { entry['entry'] = 3 }))).toEqual(bad(words.mustBeString(`${AT}.entry`, 3)))
  })
})

describe('hashRule', () => {
  const MODULE = 'module bytes'
  const withModule = (change: (entry: Record<string, unknown>) => void): ReturnType<typeof hashRule> =>
    hashRule(withEntry((entry) => { entry['module'] = 'm.wasm'; change(entry) }, { 'm.wasm': MODULE }))

  it('accepts the hash that is the SHA-256 of the module', () => {
    expect(withModule((entry) => { entry['hash'] = sha(MODULE) })).toEqual([])
  })

  it('names the hash a module has when the one declared differs', () => {
    expect(withModule((entry) => { entry['hash'] = '0'.repeat(64) })).toEqual(bad(words.hashDiffers(AT, 'm.wasm', sha(MODULE))))
  })

  it('wants 64 lower-case hexadecimal digits', () => {
    for (const hash of ['abc', sha(MODULE).toUpperCase(), 5]) expect(withModule((entry) => { entry['hash'] = hash })).toEqual(bad(words.hashFormat(AT, 'hash', hash)))
  })

  it('wants a hash with its module and a module with its hash', () => {
    expect(withModule(() => undefined)).toEqual(bad(words.moduleNeedsHash(AT, 'module')))
    expect(hashRule(withEntry((entry) => { entry['hash'] = sha(MODULE) }))).toEqual(bad(words.hashNeedsModule(AT, 'module')))
  })

  it('wants a module for a component and for an export', () => {
    expect(hashRule(withEntry((entry) => { entry['hosting'] = 'component' }))).toEqual(bad(words.componentNeedsModule(AT)))
    expect(hashRule(withEntry((entry) => { entry['export'] = 'orivon:names/resolver@0.1.0' }))).toEqual(bad(words.exportNeedsModule(AT)))
  })

  it('takes the hash of an extension to be the hash of its crx', () => {
    const extension = (hash: string): ReturnType<typeof hashRule> => hashRule(withEntry((entry) => {
      for (const key of Object.keys(entry)) delete entry[key]
      Object.assign(entry, { type: 'extension', id: 'ext', name: 'Ext', crx: 'e.crx', hash })
    }, { 'e.crx': 'crx bytes' }))
    expect(extension(sha('crx bytes'))).toEqual([])
    expect(extension('1'.repeat(64))).toEqual(bad(words.hashDiffers(AT, 'e.crx', sha('crx bytes'))))
  })
})

describe('iconRule', () => {
  it('draws PNG, WebP, ICO and SVG by their first bytes', () => {
    expect(isDrawableImage(PNG)).toBe(true)
    expect(isDrawableImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe(true)
    expect(isDrawableImage(Buffer.from([0, 0, 1, 0, 1, 0]))).toBe(true)
    expect(isDrawableImage(Buffer.from('﻿<?xml version="1.0"?>\n<!-- c -->\n<svg viewBox="0 0 1 1"/>'))).toBe(true)
    expect(isDrawableImage(Buffer.from('GIF89a'))).toBe(false)
    expect(isDrawableImage(Buffer.from('<html><svg/></html>'))).toBe(false)
    expect(isDrawableImage(Buffer.alloc(0))).toBe(false)
    expect(isDrawableImage(Buffer.from('<!-- a --> <!-- b -->\n<!DOCTYPE svg>\n<SVG xmlns="http://www.w3.org/2000/svg"/>'))).toBe(true)
    expect(isDrawableImage(Buffer.from('<!-- never closed <svg>'))).toBe(false)
    expect(isDrawableImage(Buffer.from('<!-->--><svg/>')), 'a comment ends at a --> after its own <!--').toBe(false)
    expect(isDrawableImage(Buffer.from(`<!--${'--><!--'.repeat(290)}`)), 'many comments and no picture, answered at once').toBe(false)
  })

  it('refuses an icon that is another kind of file', () => {
    expect(iconRule(withEntry((entry) => { entry['icon'] = 'pic.gif' }, { 'pic.gif': 'GIF89a....' }))).toEqual(bad(words.iconNotImage(AT)))
  })

  it('refuses an icon past iconBytes, and takes one of exactly that size', () => {
    const max = integrationLimit(REAL, 'iconBytes') ?? 0
    const png = (size: number): Buffer => Buffer.concat([PNG, Buffer.alloc(size - PNG.length)])
    expect(iconRule(withEntry((entry) => { entry['icon'] = 'big.png' }, { 'big.png': png(max + 1) }))).toEqual(bad(words.iconTooBig(AT, max + 1, max)))
    expect(iconRule(withEntry((entry) => { entry['icon'] = 'big.png' }, { 'big.png': png(max) }))).toEqual([])
  })

  it('leaves an icon that is not a file to the paths rule', () => {
    expect(iconRule(withEntry((entry) => { entry['icon'] = 'gone.svg' }))).toEqual([])
  })
})

describe('usesRule', () => {
  const usesFindings = (uses: unknown): ReturnType<typeof usesRule> => usesRule(withEntry((entry) => { entry['uses'] = uses }))
  const use = (code: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ code, why: 'Because.', ...extra })

  it('takes a code Orivon ships, with a why', () => {
    expect(usesFindings([use('IPFS_0_1'), use('BTC_NET_0_1_READONLY', { optional: true })])).toEqual([])
  })

  it('refuses a code that does not parse, one nobody defines, one used twice and a why that is not text', () => {
    expect(usesFindings([use('ipfs')])).toEqual(bad(words.notStandardCode(`${AT}.uses[0].code`, 'ipfs')))
    expect(usesFindings([use('NOPE_0_1')])).toEqual(bad(words.codeNotOfficial(`${AT}.uses[0].code`, 'NOPE_0_1')))
    expect(usesFindings([use('IPFS_0_1'), use('IPFS_0_1')])).toEqual(bad(words.usesRepeats(`${AT}.uses[1]`, 'IPFS_0_1')))
    expect(usesFindings([use('IPFS_0_1', { why: ' ' })])).toEqual(bad(words.usesWhy(`${AT}.uses[0]`, ' ')))
    expect(usesFindings([{ code: 'IPFS_0_1' }])).toEqual(bad(words.usesWhy(`${AT}.uses[0]`, undefined)))
  })

  it('takes a code a standard entry of the same manifest defines, and warns of one another site defines', () => {
    const manifestWith = (code: string): ReturnType<typeof usesRule> => usesRule(withEntry((entry) => { entry['uses'] = [use(code)] }))
    expect(manifestWith('TRADE_0_1@example.com')).toEqual([warning(MANIFEST_PATH, words.codeDefinedElsewhere(`${AT}.uses[0].code`, 'TRADE_0_1@example.com', 'example.com'))])
  })

  it('refuses a use that is no object, an unknown field of it, a missing code and an optional that is no boolean', () => {
    expect(usesFindings(['x'])).toEqual(bad(words.usesNotObject(`${AT}.uses[0]`, 'x')))
    expect(usesFindings([use('IPFS_0_1', { colour: 1 })])).toEqual(bad(words.unknownField(`${AT}.uses[0]`, 'colour')))
    expect(usesFindings([{ why: 'x' }])).toEqual(bad(words.required(`${AT}.uses[0].code`)))
    expect(usesFindings([use('IPFS_0_1', { optional: 'no' })])).toEqual(bad(words.mustBeBoolean(`${AT}.uses[0].optional`, 'no')))
  })

  it('refuses a list that is not one, and an empty one', () => {
    expect(usesFindings('x')).toEqual(bad(words.mustBeArray(`${AT}.uses`, 'x')))
    expect(usesFindings([])).toEqual(bad(words.mustNotBeEmpty(`${AT}.uses`)))
  })
})

describe('flagsRule', () => {
  it('takes onTheFly as true or false and wants background to be true when it is there', () => {
    expect(flagsRule(withEntry((entry) => { entry['onTheFly'] = false; entry['background'] = true }))).toEqual([])
    expect(flagsRule(withEntry((entry) => { entry['onTheFly'] = 'yes' }))).toEqual(bad(words.mustBeBoolean(`${AT}.onTheFly`, 'yes')))
    expect(flagsRule(withEntry((entry) => { entry['background'] = false }))).toEqual(bad(words.mustBeTrue(`${AT}.background`, false)))
  })
})
