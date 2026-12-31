// What each command does in a project that is a Web3site: a manifest that declares no integrations, whose site folder is the
// one `site` names, or the out folder `dist` when a `build` makes it. The committed project is `fixtures/site/`.
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { sourceDigest } from '../src/bundle/build-source.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { SDK_VERSION } from '../src/version.ts'
import * as words from '../src/words.ts'
import { run, temporary } from './bundle-support.ts'
import { digestOf } from './build-support.ts'
import { FIXTURES } from './support.ts'

vi.setConfig({ testTimeout: 300_000 })

const SITE = `${FIXTURES}site`
const NO_ENV = { PATH: '' }
const MANIFEST = '.well-known/orivon.json'
const HASH_LINE = /^Bundle sha256:[0-9a-f]{64} · \d+ files · \d+ bytes$/

/** The committed project in a folder of its own, so a command may write beside it. */
function siteCopy (): string {
  const root = temporary()
  cpSync(SITE, root, { recursive: true })
  return root
}

/**
 * The same project with a `build`: its site folder is the out folder `dist`, which a build makes and this moves in by hand, with the
 * manifest keys in `orivon.json` and the record the build would have written, or leaves out.
 */
function builtCopy (made = true): string {
  const root = siteCopy()
  const manifest = JSON.parse(readFileSync(join(root, 'site', MANIFEST), 'utf8')) as Record<string, unknown>
  writeFileSync(join(root, 'orivon.json'), JSON.stringify({ build: { command: 'npm run build', output: 'build' }, gate: 'off', ...manifest }))
  if (made) {
    renameSync(join(root, 'site'), join(root, 'dist'))
    mkdirSync(join(root, '.orivon'))
    const record = { sdk: SDK_VERSION, out: 'dist', manifest: sourceDigest(loadProject(root).project as Project), output: digestOf(''), gate: { mode: 'off' }, site: digestOf(''), written: digestOf('') }
    writeFileSync(join(root, '.orivon', 'build.json'), `${JSON.stringify(record, null, 2)}\n`)
  } else {
    rmSync(join(root, 'site'), { recursive: true })
  }
  return root
}

const manifestOf = (root: string, folder: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, folder, MANIFEST), 'utf8')) as Record<string, unknown>

describe.each([['site', siteCopy], ['dist', builtCopy]])('a Web3site whose folder is %s', (folder, copy) => {
  it('is checked as a manifest, files and capability keys, with no count of integrations, and the closing line does not send a site to the integrations screens', async () => {
    const ran = await run(copy(), NO_ENV, 'check')
    // A folder `build` made names no script or style sheet of its own, so its entry page is told what that costs at an address of more than one part.
    expect(ran).toEqual({ code: 0, out: [...(folder === 'dist' ? [`hint index.html: ${words.reachEntryNothingTells}`] : []), words.siteSummary([], 0, 0), words.SITE_CLOSING], err: [] })
    expect(ran.out.join('\n')).not.toMatch(/\b0 integrations\b/)
  })

  it('has no integration to test, and says so with exit 0', async () => {
    expect(await run(copy(), NO_ENV, 'test')).toEqual({ code: 0, out: [words.testNoIntegrations], err: [] })
  })

  it('says the Store lists integrations and how a site is published instead, with exit 0 and nothing written', async () => {
    const root = copy()
    expect(await run(root, NO_ENV, 'listing')).toEqual({ code: 0, out: [words.listingNoIntegrations], err: [] })
    expect(existsSync(join(root, '.orivon', words.LISTING_DRAFT_FILE))).toBe(false)
  })

  it('finds no problem in the project, and no vendored runtime to compare', async () => {
    const ran = await run(copy(), NO_ENV, 'doctor')
    expect(ran.code).toBe(0)
    expect(ran.out.some((line) => line.includes(words.doctorRuntime))).toBe(false)
    expect(ran.out.some((line) => line.includes(words.doctorProject))).toBe(true)
    expect(ran.out.at(-1)).toMatch(/, 0 failures$/)
  })

  it('hashes the folder it names, then checks, packs and still has no listing to write', async () => {
    const root = copy()
    const hashed = await run(root, NO_ENV, 'hash')
    expect(hashed.code).toBe(0)
    expect(hashed.out.slice(0, -1)).toEqual([words.hashWrote(`${folder}/.well-known/orivon-ddoc.json`)])
    expect(hashed.out.at(-1)).toMatch(HASH_LINE)
    expect(await run(root, NO_ENV, 'hash', '--check')).toMatchObject({ code: 0 })
    const packed = await run(root, NO_ENV, 'pack')
    expect(packed.code).toBe(0)
    expect(existsSync(join(root, '.orivon', 'my-site-1.0.0.car'))).toBe(true)
    expect(await run(root, NO_ENV, 'listing')).toEqual({ code: 0, out: [words.listingNoIntegrations], err: [] })
    expect(manifestOf(root, folder)['id']).toBe('my-site')
  })
})

describe('a project with a build whose folder is not made yet', () => {
  it('names dist in every sentence that names the folder', async () => {
    const root = builtCopy(false)
    const missing = `problem ${MANIFEST}: ${words.manifestMissing('dist', MANIFEST)}`
    for (const command of ['test', 'listing']) expect(await run(root, NO_ENV, command), command).toEqual({ code: 1, out: [missing], err: [] })
    const unbuilt = { code: 1, out: [`problem .orivon/build.json: ${words.buildFirst}`], err: [] }
    for (const command of ['check', 'hash', 'pack']) expect(await run(root, NO_ENV, command), command).toEqual(unbuilt)
  })
})

describe('dev in a project with a build and no dev section, and in a project with no build', () => {
  it('names the two keys to add, and that init writes them, when the project has no dev section: exit 1, nothing written, nothing watched', async () => {
    const root = builtCopy(false)
    expect(await run(root, NO_ENV, 'dev')).toEqual({ code: 1, out: [`problem orivon.json: ${words.devNoDevSection}`], err: [] })
    expect(existsSync(join(root, 'dist'))).toBe(false)
  })

  it('does so also when the folder a build makes is there, which dev does not read', async () => {
    expect(await run(builtCopy(), NO_ENV, 'dev', '--no-watch')).toEqual({ code: 1, out: [`problem orivon.json: ${words.devNoDevSection}`], err: [] })
  })

  it('says how to serve a site that declares no integration, in place of the steps that load a folder, writing and watching nothing', async () => {
    const root = siteCopy()
    const ran = await run(root, NO_ENV, 'dev')
    expect(ran).toEqual({ code: 0, out: [words.devSiteFolder('site', 4780)], err: [] })
    expect(existsSync(join(root, 'site', '.well-known', 'orivon-ddoc.json'))).toBe(false)
  })

  it('names the folder the project says and the port it gives, and reports a manifest it cannot read as before', async () => {
    const root = siteCopy()
    renameSync(join(root, 'site'), join(root, 'web'))
    writeFileSync(join(root, 'orivon.json'), JSON.stringify({ site: 'web', start: { command: 'x', url: 'http://127.0.0.1:5173' }, port: 4999 }))
    expect(await run(root, NO_ENV, 'dev')).toEqual({ code: 0, out: [words.devSiteFolder('web', 4999)], err: [] })
    writeFileSync(join(root, 'web', MANIFEST), '{')
    const broken = await run(root, NO_ENV, 'dev', '--no-watch')
    expect(broken.code).toBe(1)
    expect(broken.out).not.toContain(words.devSiteFolder('web', 4999))
  })

  it('still hashes and prints the steps of a project that declares an integration, as before', async () => {
    const root = siteCopy()
    writeFileSync(join(root, 'site', MANIFEST), JSON.stringify({ ...manifestOf(root, 'site'), integrations: [{ type: 'name-resolution', id: 'names', name: 'Names', namespaces: ['.acme'], codes: ['NAMES_0_3'], entry: 'index.html' }] }))
    const ran = await run(root, NO_ENV, 'dev', '--no-watch')
    expect(ran.out).not.toContain(`problem orivon.json: ${words.devNoDevSection}`)
    expect(ran.out.some((line) => /^Bundle sha256:[0-9a-f]{64}$/.test(line))).toBe(true)
    expect(ran.out.some((line) => line.startsWith('this Web3site has no integration'))).toBe(false)
  })
})

describe('check of a site manifest that lists standards', () => {
  it('names the codes between what was read and the counts, as it does for an integration', async () => {
    const root = siteCopy()
    writeFileSync(join(root, 'site', MANIFEST), JSON.stringify({ ...manifestOf(root, 'site'), standards: ['ETH_0_1'] }))
    expect(await run(root, NO_ENV, 'check')).toEqual({ code: 0, out: [words.siteSummary(['ETH_0_1'], 0, 0), words.SITE_CLOSING], err: [] })
  })

  it('counts a problem in the manifest as one, and still says what was read', async () => {
    const root = siteCopy()
    writeFileSync(join(root, 'site', MANIFEST), JSON.stringify({ ...manifestOf(root, 'site'), id: '' }))
    expect(await run(root, NO_ENV, 'check')).toEqual({
      code: 1,
      out: [`problem ${MANIFEST}: ${words.idLength(0, 255)}`, words.siteSummary([], 1, 0), words.SITE_CLOSING],
      err: []
    })
  })
})

describe('a project whose manifest declares integrations but none with an id', () => {
  it('fails test, as a project that has something to test and cannot', async () => {
    const root = siteCopy()
    writeFileSync(join(root, 'site', MANIFEST), JSON.stringify({ ...manifestOf(root, 'site'), integrations: [{ type: 'name-resolution' }] }))
    expect(await run(root, NO_ENV, 'test')).toEqual({ code: 1, out: [words.testNoUsableIntegrations], err: [] })
  })
})
