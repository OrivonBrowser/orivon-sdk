// A tree `build` made the visitor page of is refused by `check`, `hash`, `hash --check` and `pack` once what the page was made from is not what the
// orivon.json and the package say now: the mode, the address, the mount and the package's own files. Each is named in a phrase of its own.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { VISITOR_FILES, visitorBytes } from '../src/bundle/visitor.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { ENV, PAGES, digestOf, pagesBuilt, projectFile, projectText } from './build-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const COMMANDS: string[][] = [['check'], ['hash'], ['hash', '--check'], ['pack']]
const refused = (...what: string[]): { code: number, out: string[], err: string[] } => ({ code: 1, out: [`problem .orivon/build.json: ${words.buildChanged(what)}`], err: [] })
const FILES = digestOf([...VISITOR_FILES].sort().map((name) => `${name}\0${createHash('sha256').update(visitorBytes(name)).digest('hex')}\n`).join(''))
const recordOf = (root: string): { gate: Record<string, unknown> } & Record<string, unknown> => JSON.parse(readFileSync(join(root, '.orivon/build.json'), 'utf8')) as never
const setGate = (root: string, gate: unknown): void => writeFileSync(join(root, 'orivon.json'), projectText({ build: { command: 'node make-site.mjs', output: 'build' }, ...(gate === undefined ? {} : { gate }) }, PAGES))

describe('what build.json records of the visitor page', () => {
  it('is the mode and a digest of the package\'s seven files, for a project that says nothing of the gate', async () => {
    const { root } = await pagesBuilt()
    expect(recordOf(root).gate).toEqual({ mode: 'page', files: FILES })
    expect(Object.keys(recordOf(root))).toEqual(['sdk', 'out', 'manifest', 'output', 'gate', 'site', 'written'])
  })

  it('holds the address and the mount as the project wrote them, and the mode card', async () => {
    const { root } = await pagesBuilt({ mode: 'card', address: 'mysite.eth', mount: '/repo' })
    expect(recordOf(root).gate).toEqual({ mode: 'card', address: 'mysite.eth', mount: '/repo', files: FILES })
  })

  it('is the mode alone when the gate is off, since no file of the package went into the site', async () => {
    const { root } = await pagesBuilt('off')
    expect(recordOf(root).gate).toEqual({ mode: 'off' })
  })

  it('is the same bytes on a second build, with no time and no path', async () => {
    const { root } = await pagesBuilt({ address: 'mysite.eth' })
    const first = readFileSync(join(root, '.orivon/build.json'), 'utf8')
    await run(root, ENV, 'build')
    expect(readFileSync(join(root, '.orivon/build.json'), 'utf8')).toBe(first)
  })
})

describe('a tree built with the visitor page', () => {
  it.each(COMMANDS)('passes %s, with the gate as it was built', async (...argv) => {
    const { root } = await pagesBuilt({ address: 'mysite.eth' })
    expect((await run(root, ENV, ...argv)).code).toBe(0)
  })

  it.each(COMMANDS)('is refused by %s when the mode changed, naming the gate mode', async (...argv) => {
    const { root } = await pagesBuilt()
    setGate(root, 'card')
    expect(await run(root, ENV, ...argv)).toEqual(refused(words.buildGateMode))
  })

  it.each(COMMANDS)('is refused by %s when the address changed, naming the gate address', async (...argv) => {
    const { root } = await pagesBuilt({ address: 'mysite.eth' })
    setGate(root, { address: 'other.eth' })
    expect(await run(root, ENV, ...argv)).toEqual(refused(words.buildGateAddress))
  })

  it('is refused when an address was added or taken away, and when the mount changed', async () => {
    const { root } = await pagesBuilt()
    setGate(root, { address: 'mysite.eth' })
    expect(await run(root, ENV, 'check')).toEqual(refused(words.buildGateAddress))
    setGate(root, undefined)
    expect((await run(root, ENV, 'check')).code).toBe(0)
    setGate(root, { mount: '/repo' })
    expect(await run(root, ENV, 'check')).toEqual(refused(words.buildGateMount))
  })

  it.each(COMMANDS)('is refused by %s when the package\'s files changed, naming them', async (...argv) => {
    const { root } = await pagesBuilt()
    const record = recordOf(root)
    writeFileSync(join(root, '.orivon/build.json'), `${JSON.stringify({ ...record, gate: { ...record.gate, files: `sha256:${'0'.repeat(64)}` } }, null, 2)}\n`)
    expect(await run(root, ENV, ...argv)).toEqual(refused(words.buildGateFiles))
  })

  it('is refused when the gate was turned off since, and when it was turned on, by the mode alone', async () => {
    const { root } = await pagesBuilt()
    setGate(root, 'off')
    expect(await run(root, ENV, 'check')).toEqual(refused(words.buildGateMode))
    const off = await pagesBuilt('off')
    setGate(off.root, undefined)
    expect(await run(off.root, ENV, 'check')).toEqual(refused(words.buildGateMode))
  })

  it('names each change at once, after the manifest and the output, in the order mode, address, mount, files', async () => {
    const { root } = await pagesBuilt({ address: 'mysite.eth' })
    const record = recordOf(root)
    writeFileSync(join(root, '.orivon/build.json'), `${JSON.stringify({ ...record, gate: { ...record.gate, files: `sha256:${'0'.repeat(64)}` } }, null, 2)}\n`)
    setGate(root, { mode: 'card', mount: '/repo' })
    projectFile(root, { id: 'other' })
    expect(await run(root, ENV, 'check')).toEqual(refused(words.buildManifestSource, words.buildGateMode, words.buildGateAddress, words.buildGateMount, words.buildGateFiles))
  })

  it('does not ask for the package\'s files when the gate was off, whatever they are', async () => {
    const { root } = await pagesBuilt('off')
    expect((await run(root, ENV, 'check')).code).toBe(0)
  })

  it('is refused as a record build did not write when build.json has no gate, as one an older SDK wrote has none', async () => {
    const { root } = await pagesBuilt()
    const { gate: _gate, ...older } = recordOf(root)
    writeFileSync(join(root, '.orivon/build.json'), `${JSON.stringify(older, null, 2)}\n`)
    expect(await run(root, ENV, 'check')).toEqual({ code: 1, out: [`problem .orivon/build.json: ${words.buildRecordUnreadable('it holds no gate record')}`], err: [] })
  })
})
