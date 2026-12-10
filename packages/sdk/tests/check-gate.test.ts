import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { prepare } from '../src/bundle/prepare.ts'
import { checkGate } from '../src/check-gate.ts'
import { problem } from '../src/findings.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { project, run } from './bundle-support.ts'
import { TABLE } from './support.ts'

vi.setConfig({ testTimeout: 60_000 })

const NO_ENV = { PATH: '/nonexistent' }
const FILES = { 'index.html': '<title>Acme</title>\n', 'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n' }
const NAMES = { type: 'name-resolution', id: 'names', name: 'Acme names', namespaces: ['.acme'], codes: ['NAMES_0_3'], entry: 'index.html', icon: 'icon.svg' }
const manifestOf = (integrations: object[]): object => ({ orivonApiVersion: 0, id: 'com.example.acme-names', name: 'Acme names', version: '1.0.0', entry: 'index.html', capabilities: {}, integrations })
const LISTING = { title: 'Acme names', description: 'Resolves .acme names.', git: 'https://github.com/acme-names/names.git', license: 'MIT' }

/** A project of the sample site holding `integrations`, with its listing, hashed. */
async function hashed (integrations: object[], config: object = { site: 'site', listing: LISTING }): Promise<string> {
  const root = project(FILES, manifestOf(integrations))
  writeFileSync(join(root, 'orivon.json'), JSON.stringify(config))
  const ran = await run(root, NO_ENV, 'hash')
  expect(ran.code, ran.out.join('\n')).toBe(0)
  return root
}

const refusal = (count: number, command: string): string => `problem ${MANIFEST_PATH}: ${words.checkFirst(count, command)}`

describe('checkGate', () => {
  it('gives nothing for a project check finds no problem in, and nothing for a warning', async () => {
    for (const namespaces of [['.acme'], ['.box']]) {
      const root = await hashed([{ ...NAMES, namespaces }])
      const { prepared } = await prepare(root)
      expect(await checkGate(prepared as NonNullable<typeof prepared>, 'orivon-sdk pack')).toEqual([])
    }
  })

  it('names the count and the command, once, for a project check finds problems in', async () => {
    const root = await hashed([{ ...NAMES, namespaces: ['.-bad'], codes: ['NAMES_9_9'] }])
    const { prepared } = await prepare(root)
    expect(await checkGate(prepared as NonNullable<typeof prepared>, 'orivon-sdk pack')).toEqual([problem(MANIFEST_PATH, words.checkFirst(2, 'orivon-sdk pack'))])
  })

  it('names a target this SDK holds no entry for as the project file\'s problem, as check does', async () => {
    const root = await hashed([NAMES], { site: 'site', orivon: 'v9.9.9' })
    const { prepared } = await prepare(root)
    expect(await checkGate(prepared as NonNullable<typeof prepared>, 'orivon-sdk pack', TABLE)).toEqual([problem(words.PROJECT_FILE, words.projectOrivon('v9.9.9', TABLE.map((entry) => entry.orivonVersion ?? entry.commit.slice(0, 9))))])
  })

  it('says it in the words of the SDK, once for one problem and once for several', () => {
    expect(words.checkFirst(1, 'orivon-sdk pack')).toBe('orivon-sdk check finds 1 problem in this project, which the browser refuses: run orivon-sdk check and fix it, then run orivon-sdk pack again')
    expect(words.checkFirst(3, 'orivon-sdk listing')).toBe('orivon-sdk check finds 3 problems in this project, which the browser refuses: run orivon-sdk check and fix them, then run orivon-sdk listing again')
  })
})

describe('pack and listing refuse what check refuses', () => {
  it('pack prints the line that says to run check, exits 1 and writes no CAR', async () => {
    const root = await hashed([{ ...NAMES, namespaces: ['.-bad'] }])
    const ran = await run(root, NO_ENV, 'pack')
    expect(ran).toEqual({ code: 1, out: [refusal(1, 'orivon-sdk pack')], err: [] })
    expect(existsSync(join(root, '.orivon'))).toBe(false)
    const checked = await run(root, NO_ENV, 'check')
    expect(checked.code).toBe(1)
    expect(checked.out[0]).toContain(words.namespaceUnroutable('integrations[0].namespaces[0]', '.-bad'))
  })

  it('listing prints the same line with its own command, exits 1 and writes no draft', async () => {
    const root = await hashed([{ ...NAMES, namespaces: ['.-bad'] }])
    const ran = await run(root, NO_ENV, 'listing')
    expect(ran).toEqual({ code: 1, out: [refusal(1, 'orivon-sdk listing')], err: [] })
    expect(existsSync(join(root, '.orivon'))).toBe(false)
  })

  it('both go on for a project whose only finding is a warning, and listing goes on after a pack that was good', async () => {
    const root = await hashed([{ ...NAMES, namespaces: ['.box'] }])
    const packed = await run(root, NO_ENV, 'pack')
    expect(packed.code, packed.out.join('\n')).toBe(0)
    const listed = await run(root, NO_ENV, 'listing')
    expect(listed.code, listed.out.join('\n')).toBe(0)
    expect(readFileSync(join(root, '.orivon', 'pack.json'), 'utf8')).toContain('"cid"')
  })

  it('refuse a project whose target this SDK holds no entry for, with the project file\'s own line', async () => {
    const root = await hashed([NAMES], { site: 'site', orivon: 'v9.9.9', listing: LISTING })
    for (const command of ['pack', 'listing']) {
      const ran = await run(root, NO_ENV, command)
      expect(ran.code, command).toBe(1)
      expect(ran.out, command).toHaveLength(1)
      expect(ran.out[0], command).toContain(`problem ${words.PROJECT_FILE}: orivon names "v9.9.9"`)
    }
  })

  it('count a problem of the project that hash cannot see, a net that is no list', async () => {
    const root = await hashed([{ type: 'protocol', id: 'p', name: 'P', schemes: ['web3'], net: 'any', entry: 'index.html' }])
    expect((await run(root, NO_ENV, 'pack')).out).toEqual([refusal(1, 'orivon-sdk pack')])
  })
})
