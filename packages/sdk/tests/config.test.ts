import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadConfig, parseConfig } from '../src/config.ts'
import { problem } from '../src/findings.ts'
import * as words from '../src/words.ts'

const only = (text: string): string[] => parseConfig(text).findings.map((finding) => finding.what)

describe('parseConfig', () => {
  it('fills the defaults of site and out', () => {
    expect(parseConfig('{ "sdk": 1 }').config).toEqual({ sdk: 1, site: 'site', out: 'out' })
  })

  it('keeps what the project says: another site folder, the targeted Orivon and the listing fields', () => {
    const text = JSON.stringify({ sdk: 1, site: 'web', out: 'dist', orivon: 'v0.1.0', listing: { title: 'T', git: 'https://example.com/g.git', changelog: 'First.', bzz: 'bzz://abc', screenshots: ['a.png'] } })
    expect(parseConfig(text).config).toEqual({ sdk: 1, site: 'web', out: 'dist', orivon: 'v0.1.0', listing: { title: 'T', git: 'https://example.com/g.git', changelog: 'First.', bzz: 'bzz://abc', screenshots: ['a.png'] } })
  })

  it('says where a syntax error is, and that the file must be an object', () => {
    expect(only('{\n  "sdk": 1\n  "site": "x"\n}')).toEqual([expect.stringContaining('is not valid JSON, at line 3 column 3')])
    expect(only('[]')).toEqual([words.configNotObject([])])
    expect(only('')).toEqual([expect.stringContaining('is not valid JSON, at line 1 column 1')])
  })

  it('refuses an unknown key, at the top and in the listing', () => {
    expect(only('{ "sdk": 1, "colour": 1 }')).toEqual([words.configExtraKey('', 'colour')])
    expect(only('{ "sdk": 1, "listing": { "price": 1 } }')).toEqual([words.configExtraKey('listing', 'price')])
  })

  it('wants sdk to be 1, a folder inside the project for site and out, and text where text is named', () => {
    expect(only('{}')).toEqual([words.configSdk(undefined)])
    expect(only('{ "sdk": 2 }')).toEqual([words.configSdk(2)])
    expect(only('{ "sdk": 1, "site": "/etc" }')).toEqual([words.configFolder('site', '/etc', 'not an absolute path')])
    expect(only('{ "sdk": 1, "out": "../out" }')).toEqual([words.configFolder('out', '../out', 'with no ".." or empty part')])
    expect(only('{ "sdk": 1, "site": "" }')).toEqual([words.configFolder('site', '', 'not empty text')])
    expect(only('{ "sdk": 1, "orivon": 4 }')).toEqual([words.configText('orivon', 4)])
    expect(only('{ "sdk": 1, "listing": 3 }')).toEqual([words.configListing(3)])
    expect(only('{ "sdk": 1, "listing": { "title": 3, "screenshots": [1] } }')).toEqual([words.configText('listing.title', 3), words.configScreenshots([1])])
  })

  it('names the file the findings are about', () => {
    expect(parseConfig('[]', 'other.json').findings).toEqual([problem('other.json', words.configNotObject([]))])
  })
})

describe('loadConfig', () => {
  const folders: string[] = []
  afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })
  const project = (text?: string): string => {
    const folder = mkdtempSync(join(tmpdir(), 'orivon-sdk-config-'))
    folders.push(folder)
    if (text !== undefined) writeFileSync(join(folder, 'orivon-sdk.json'), text)
    return folder
  }

  it('reads orivon-sdk.json of the folder it is given, or the file --config names, and roots the project where the file is', () => {
    const folder = project('{ "sdk": 1 }')
    expect(loadConfig(folder)).toMatchObject({ root: folder, file: 'orivon-sdk.json', config: { sdk: 1, site: 'site', out: 'out' }, findings: [] })
    writeFileSync(join(folder, 'other.json'), '{ "sdk": 1, "site": "web" }')
    expect(loadConfig(tmpdir(), join(folder, 'other.json'))).toMatchObject({ root: folder, file: join(folder, 'other.json'), config: { site: 'web' } })
  })

  it('reads orivon-sdk.json inside a folder --config names, with or without a trailing slash, and names it that way in a finding', () => {
    const folder = project('{ "sdk": 1, "site": "web" }')
    expect(loadConfig(tmpdir(), folder)).toMatchObject({ root: folder, file: join(folder, 'orivon-sdk.json'), config: { site: 'web' }, findings: [] })
    expect(loadConfig(tmpdir(), `${folder}/`)).toMatchObject({ root: folder, config: { site: 'web' } })
    expect(loadConfig(dirname(folder), basename(folder))).toMatchObject({ root: folder, file: join(basename(folder), 'orivon-sdk.json'), config: { site: 'web' } })
    writeFileSync(join(folder, 'orivon-sdk.json'), '[]')
    expect(loadConfig(dirname(folder), basename(folder)).findings).toEqual([problem(join(basename(folder), 'orivon-sdk.json'), words.configNotObject([]))])
  })

  it('says a folder that holds no project file is missing it, naming the file inside the folder, never a raw EISDIR', () => {
    const folder = project()
    const loaded = loadConfig(dirname(folder), basename(folder))
    expect(loaded.findings).toEqual([problem(join(basename(folder), 'orivon-sdk.json'), words.configMissing())])
    expect(JSON.stringify(loaded.findings)).not.toContain('EISDIR')
  })

  it('says in plain words what to pass when the path cannot be read at all', () => {
    const folder = project('{ "sdk": 1 }')
    const through = join(folder, 'orivon-sdk.json', 'inside')
    const found = loadConfig(tmpdir(), through).findings
    expect(found).toHaveLength(1)
    expect(found[0]?.what).toMatch(/^cannot be read: /)
    expect(found[0]?.what).toContain('--config takes the path of orivon-sdk.json, or of the folder that holds it')
    expect(found[0]?.what).not.toContain('EISDIR')
  })

  it('says how to make a file that is missing', () => {
    const folder = project()
    expect(loadConfig(folder).findings).toEqual([problem('orivon-sdk.json', words.configMissing())])
    expect(words.configMissing()).toContain('{"sdk": 1}')
  })
})
