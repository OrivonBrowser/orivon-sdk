import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseArgs } from '../src/args.ts'
import { knownTargets, nameOf } from '../src/compat.ts'
import { run as dev, spec } from '../src/commands/dev.ts'
import type { DevOptions } from '../src/commands/dev.ts'
import * as words from '../src/words.ts'
import { BASE_MANIFEST, MANIFEST } from './bundle-fixtures.ts'
import { project, run, temporary } from './bundle-support.ts'
import { saveByRename } from './save-by-rename.ts'
import { FIXTURES, REAL } from './support.ts'

const NO_ENV = {}
const PAGES = `${FIXTURES}pages`
const WITH_MODE = { ...REAL, developerMode: true }
const WITHOUT_MODE = { ...REAL, developerMode: false }

/** A manifest that declares one integration, which is what `dev` takes a project to hold when it prints the steps that load a folder. */
const WITH_INTEGRATION = { ...BASE_MANIFEST, integrations: [{ type: 'name-resolution', id: 'names', name: 'Names', namespaces: ['.acme'], codes: ['NAMES_0_3'], entry: 'index.html' }] }

function pagesCopy (): string {
  const root = temporary()
  cpSync(PAGES, root, { recursive: true })
  return root
}

interface Ran {
  code: number
  out: string[]
  err: string[]
}

async function runDev (cwd: string, argv: string[], options: DevOptions = {}): Promise<Ran> {
  const parsed = parseArgs('dev', argv, spec)
  if (!parsed.ok) throw new Error(parsed.message)
  const out: string[] = []
  const err: string[] = []
  const code = await dev(parsed.parsed, { cwd, env: NO_ENV, out: (line) => out.push(line), err: (line) => err.push(line) }, options)
  return { code, out, err }
}

/** The hash `hash` prints for the project, as the string the browser's card shows. */
async function hashOf (root: string): Promise<string> {
  return /^Bundle (sha256:[0-9a-f]{64}) /.exec((await run(root, NO_ENV, 'hash')).out.at(-1) ?? '')?.[1] ?? ''
}

async function until (found: () => boolean): Promise<void> {
  for (let waited = 0; !found(); waited += 10) {
    if (waited > 4000) throw new Error('the watch did not print what the spec waits for')
    await new Promise((done) => setTimeout(done, 10))
  }
}

describe('dev --no-watch in an Orivon that has Unpacked integrations', () => {
  it('prints the bundle hash and the steps that load the folder, with the absolute path of the site', async () => {
    const root = pagesCopy()
    const hash = await hashOf(root)
    expect(hash).toMatch(/^sha256:[0-9a-f]{64}$/)
    const ran = await runDev(root, ['--no-watch'], { table: [WITH_MODE] })
    expect(ran).toEqual({ code: 0, out: [words.devHash(hash), ...words.devSteps(join(root, 'site'))], err: [] })
    expect(ran.out[0]).toBe(`Bundle ${hash}`)
    expect(ran.out[1]).toBe('In Orivon: Settings > Developer, turn on "Unpacked integrations" (once).')
    expect(ran.out[2]).toBe(`Then Integrations > Unpacked > Add folder... and choose ${join(root, 'site')}.`)
  })

  it('writes the declared files first, as hash does, and says which', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' }, WITH_INTEGRATION)
    const ran = await runDev(root, ['--no-watch'], { table: [WITH_MODE] })
    expect(ran.out.slice(0, 2)).toEqual([words.hashWrote(`site/${MANIFEST}`), words.hashWrote('site/.well-known/orivon-ddoc.json')])
    expect(ran.out[2]).toBe(`Bundle ${await hashOf(root)}`)
    expect(JSON.parse(readFileSync(join(root, 'site', MANIFEST), 'utf8')).assets).toEqual(['a.js'])
  })

  // Windows writes no file by a name the browser refuses, so no folder there holds one.
  it.skipIf(process.platform === 'win32')('ends with the problems, exit 1, when the folder cannot be hashed', async () => {
    expect(await runDev(temporary(), ['--no-watch'], { table: [WITH_MODE] })).toEqual({ code: 1, out: [`problem orivon.json: ${words.projectNoFile}`], err: [] })
    const root = project({ 'index.html': 'x', 'bad:name.js': 'x' }, WITH_INTEGRATION)
    const ran = await runDev(root, ['--no-watch'], { table: [WITH_MODE] })
    expect(ran.code).toBe(1)
    expect(ran.out[0]).toMatch(/^problem bad:name\.js: /)
  })

  it('names a target the project file asks for and the table lacks', async () => {
    const root = pagesCopy()
    writeFileSync(join(root, 'orivon.json'), '{"site": "site", "orivon": "v9.9.9"}\n')
    const ran = await runDev(root, ['--no-watch'], { table: [WITH_MODE] })
    expect(ran.code).toBe(1)
    expect(ran.out.at(-1)).toBe(`problem orivon.json: ${words.projectOrivon('v9.9.9', knownTargets([WITH_MODE]))}`)
  })
})

describe('dev in an Orivon that has no Unpacked integrations', () => {
  it('prints the hash, says why there is no folder to load, and gives the from-source recipe and its steps', async () => {
    const root = pagesCopy()
    const ran = await runDev(root, ['--no-watch'], { table: [{ ...WITHOUT_MODE, orivonVersion: '0.1.0' }] })
    expect(ran.code).toBe(0)
    expect(ran.err).toEqual([])
    expect(ran.out.slice(0, 2)).toEqual([words.devHash(await hashOf(root)), words.devNoUnpacked(nameOf({ ...WITHOUT_MODE, orivonVersion: '0.1.0' }), true)])
    expect(ran.out[1]).toBe('the targeted Orivon 0.1.0 has no Unpacked integrations, so it cannot load a folder: run Orivon from source with the recipe below instead.')
    const recipe = JSON.parse(ran.out[2] ?? '') as Record<string, unknown>
    expect(recipe).toMatchObject({ id: 'acme-names', name: 'Acme names', eth: 'acme-names.eth', site: 'site', manifest: 'site/.well-known/orivon.json' })
    expect(recipe['port']).toBeGreaterThanOrEqual(8900)
    expect(recipe['port']).toBeLessThanOrEqual(8999)
    expect(ran.out.slice(3)).toEqual(words.devFromSource('acme-names', join(root, 'site')))
    expect(ran.out.join('\n')).not.toContain('In Orivon:')
  })

  it('says plainly that no released Orivon runs integrations yet when the synced commit is no release', async () => {
    const ran = await runDev(pagesCopy(), ['--no-watch'], { table: [{ ...WITHOUT_MODE, orivonVersion: null }] })
    expect(ran.out[1]).toBe(`${nameOf({ ...WITHOUT_MODE, orivonVersion: null })} is no release, and no released Orivon runs integrations yet: run Orivon from source with the recipe below to load a folder.`)
    expect(ran.out[1]).toContain('the targeted Orivon at ')
  })

  it('treats an entry synced before the field existed as one with no Unpacked integrations', async () => {
    const old = structuredClone(REAL) as Partial<typeof REAL>
    delete old.developerMode
    expect((await runDev(pagesCopy(), ['--no-watch'], { table: [old as typeof REAL] })).out[1]).toBe(words.devNoUnpacked(nameOf(old as typeof REAL), old.orivonVersion !== null))
  })
})

describe('dev --recipe', () => {
  it('prints the recipe alone on standard output and the steps of the path on standard error, and writes nothing', async () => {
    const root = project({ 'index.html': 'x' }, { ...BASE_MANIFEST, id: 'com.example.names-of-acme' })
    const before = readFileSync(join(root, 'site', MANIFEST), 'utf8')
    const ran = await runDev(root, ['--recipe'], { table: [WITH_MODE] })
    expect(ran.code).toBe(0)
    expect(ran.out).toHaveLength(1)
    expect(JSON.parse(ran.out[0] ?? '')).toEqual({ id: 'names-of-acme', name: 'Nested vector', port: expect.any(Number), eth: 'names-of-acme.eth', site: 'site', manifest: 'site/.well-known/orivon.json' })
    expect(ran.err).toEqual(words.devFromSource('names-of-acme', join(root, 'site')))
    expect(readFileSync(join(root, 'site', MANIFEST), 'utf8')).toBe(before)
    expect(existsSync(join(root, 'site', '.well-known/orivon-ddoc.json'))).toBe(false)
  })

  it('prints the recipe for a site that declares no integration too, which the sentence on serving it does not replace', async () => {
    const root = project({ 'index.html': 'x' }, { ...BASE_MANIFEST, id: 'com.example.plain-site' })
    const ran = await runDev(root, ['--recipe'], { table: [WITH_MODE] })
    expect(ran.code).toBe(0)
    expect(JSON.parse(ran.out[0] ?? '')).toMatchObject({ id: 'plain-site' })
    expect(ran.out.join('\n')).not.toContain('this Web3site has no integration')
  })

  it('names only the public repositories', () => {
    expect(words.devFromSource('x', 'site').join('\n')).toMatch(/github\.com\/OrivonBrowser\/orivon-mvp.*github\.com\/OrivonBrowser\/orivon-ports/s)
  })

  it('refuses a package name with no last label to name the recipe after', async () => {
    const root = project({ 'index.html': 'x' }, { ...BASE_MANIFEST, id: 'single' })
    expect(await runDev(root, ['--recipe'], { table: [WITH_MODE] })).toEqual({ code: 1, out: [`problem ${MANIFEST}: ${words.devNoPackageName}`], err: [] })
  })
})

describe('dev through the command line', () => {
  it('runs as a command of the SDK, with the table the package ships', async () => {
    const ran = await run(PAGES, NO_ENV, 'dev', '--no-watch')
    expect(ran.code).toBe(0)
    expect(ran.out[0]).toMatch(/^Bundle sha256:[0-9a-f]{64}$/)
    expect(ran.err).toEqual([])
    expect((await run(PAGES, NO_ENV, 'dev', '--watch')).err).toEqual([words.usageError(words.unknownOption('dev', '--watch'))])
  })
})

describe('dev watches the site folder', () => {
  const bundles = (out: readonly string[]): string[] => out.filter((line) => line.startsWith('Bundle '))

  /** `dev` started on the project, watching with a short pause; `finish` ends the watch and answers its exit code. */
  async function watching (root: string, extra: DevOptions = {}): Promise<{ out: string[], finish: () => Promise<number> }> {
    const stop = new AbortController()
    const out: string[] = []
    const parsed = parseArgs('dev', [], spec)
    if (!parsed.ok) throw new Error(parsed.message)
    const ended = dev(parsed.parsed, { cwd: root, env: NO_ENV, out: (line) => out.push(line), err: () => undefined }, { table: [WITH_MODE], debounceMs: 20, signal: stop.signal, ...extra })
    await until(() => out.includes(words.devWatching(join(root, 'site'))))
    return { out, finish: async () => { stop.abort(); return ended } }
  }

  it('hashes again after a change, prints the new hash once, ignores a change that leaves the hash, and ends at the signal', async () => {
    const root = pagesCopy()
    const { out, finish } = await watching(root)
    const [first] = bundles(out)
    expect(bundles(out)).toHaveLength(1)

    writeFileSync(join(root, 'site', 'extra.js'), 'export {}\n')
    await until(() => bundles(out).length === 2)
    expect(bundles(out)[1]).not.toBe(first)
    expect(bundles(out)[1]).toBe(`Bundle ${await hashOf(root)}`)
    expect(JSON.parse(readFileSync(join(root, 'site', MANIFEST), 'utf8')).assets).toContain('extra.js')

    writeFileSync(join(root, 'site', '.DS_Store'), 'x')
    await new Promise((done) => setTimeout(done, 200))
    expect(bundles(out)).toHaveLength(2)
    expect(await finish()).toBe(0)
  })

  it('hashes again after a file saved by rename, as `sed -i` and editors that save safely do, and again after the edit written in place after it', async () => {
    const root = pagesCopy()
    const page = join(root, 'site', 'index.html')
    const { out, finish } = await watching(root)
    saveByRename(page, readFileSync(page, 'utf8').replace('<p>', '<p>Saved by rename. '))
    await until(() => bundles(out).length === 2)
    await new Promise((done) => setTimeout(done, 500))
    writeFileSync(page, readFileSync(page, 'utf8').replace('<p>', '<p>Written in place. '))
    await until(() => bundles(out).length === 3)
    expect(bundles(out)[2]).toBe(`Bundle ${await hashOf(root)}`)
    expect(await finish()).toBe(0)
  })

  it('keeps an edit of the manifest that lands after it read the folder and before it wrote, and hashes the folder again with the edit', async () => {
    const root = pagesCopy()
    const path = join(root, 'site', MANIFEST)
    let armed = false
    let looked = 0
    const { out, finish } = await watching(root, {
      beforeCheck: () => {
        if (!armed) return
        looked += 1
        if (looked === 1) writeFileSync(path, `${JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf8')), version: '9.9.9' }, null, 2)}\n`)
      }
    })
    armed = true
    writeFileSync(join(root, 'site', 'extra.js'), 'export {}\n')
    await until(() => bundles(out).length === 2)
    const manifest = JSON.parse(readFileSync(path, 'utf8'))
    expect(manifest.version).toBe('9.9.9')
    expect(manifest.assets).toContain('extra.js')
    expect(looked).toBe(2)
    expect(bundles(out)[1]).toBe(`Bundle ${await hashOf(root)}`)
    expect(await finish()).toBe(0)
  })

  // On Windows that name writes the stream name.js of a file named bad, which the browser takes.
  it.skipIf(process.platform === 'win32')('says what stops the hash, and prints the hash again once the folder can be hashed', async () => {
    const root = pagesCopy()
    const { out, finish } = await watching(root)
    writeFileSync(join(root, 'site', 'bad:name.js'), 'x')
    await until(() => out.some((line) => line.startsWith('problem bad:name.js: ')))
    expect(bundles(out)).toHaveLength(1)
    rmSync(join(root, 'site', 'bad:name.js'))
    await until(() => bundles(out).length === 2)
    expect(bundles(out)[1]).toBe(bundles(out)[0])
    expect(await finish()).toBe(0)
  })
})
