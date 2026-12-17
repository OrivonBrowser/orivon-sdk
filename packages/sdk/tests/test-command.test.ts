import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { createTestHost, loadEntry, runCodeVectors } from '@orivon/integration/test-host'
import { OFFICIAL_MODULES } from '@orivon/standards'
import { describe, expect, it } from 'vitest'
import { loadCompat, nameOf } from '../src/compat.ts'
import { run as testRun, spec } from '../src/commands/test.ts'
import { parseArgs } from '../src/args.ts'
import type { CompatEntry } from '../src/compat.ts'
import * as words from '../src/words.ts'
import { MANIFEST, BASE_MANIFEST } from './bundle-fixtures.ts'
import { project, run, temporary } from './bundle-support.ts'
import { FIXTURES } from './support.ts'

const NO_ENV = {}
const PAGES = `${FIXTURES}pages`
const FIXTURE_ENTRY = { type: 'name-resolution', id: 'acme-names', name: 'Acme names', namespaces: ['.acme'], codes: ['NAMES_0_3'], entry: 'names.html' }

/** The passing project in a folder of its own, so a spec may change a file of its site. */
function pagesCopy (): string {
  const root = temporary()
  cpSync(PAGES, root, { recursive: true })
  return root
}

/** Refuses the name the offline vector sends, and answers every other with a record type the standard does not list. */
const WRONG_RECORD = `(() => {
  window.orivonIntegration.provide('NAMES_0_3', {
    async resolve (_context, name) {
      if (name.includes('!')) throw Object.assign(new Error(\`\${name} is not a name\`), { code: 'invalid' })
      return { ownerDefault: null, records: [{ type: 'carrier-pigeon', value: 'coo' }], provenance: { by: 'Acme names', proven: false } }
    }
  })
})()
`

/** Answers the name the offline vector sends, where the standard says invalid. */
const ANSWERS_EVERYTHING = `(() => {
  window.orivonIntegration.provide('NAMES_0_3', {
    async resolve () {
      return { ownerDefault: null, records: [], provenance: { by: 'Acme names', proven: false } }
    }
  })
})()
`

const write = (root: string, path: string, text: string): void => writeFileSync(join(root, 'site', path), text)

/** What the browser's own host and runner say about the entry of the fixture, asked directly. */
async function direct (root: string, live = false, entryId = 'acme-names', code = 'NAMES_0_3', page = 'names.html'): Promise<{ passed: number, skipped: number, format: string }> {
  const manifest = JSON.parse(readFileSync(join(root, 'site', MANIFEST), 'utf8')) as { integrations: never[] }
  const host = createTestHost({ manifest, entryId })
  try {
    await loadEntry(join(root, 'site'), page, host.host)
    const report = await runCodeVectors(host, code, { includeLive: live })
    return { passed: report.passed, skipped: report.skipped, format: report.format() }
  } finally {
    host.close()
  }
}

/** A project of `integrations` and the files they need, for the entries the specs build by hand. */
function projectOf (integrations: object[], files: Record<string, string> = {}): string {
  return project({ 'index.html': '<title>x</title>', ...files }, { ...BASE_MANIFEST, integrations })
}

describe('test on a project that passes', () => {
  it('prints one line per code with the counts the browser\'s runner reports, a summary, and exits 0', async () => {
    const { passed, skipped, format } = await direct(PAGES)
    expect(format).toBe('')
    const ran = await run(PAGES, NO_ENV, 'test')
    expect(ran).toEqual({
      code: 0,
      out: [words.testCodeLine('acme-names', 'NAMES_0_3', passed, skipped), words.testSummary(1, 1, passed, skipped, 0), words.TEST_SKIPPED_NOTE],
      err: []
    })
  })

  it('takes the project file from --config, and says nothing about skipped vectors when --live runs them', async () => {
    const ran = await run(temporary(), NO_ENV, 'test', '--config', `${PAGES}/orivon.json`)
    expect(ran.code).toBe(0)
    expect(ran.out[0]).toMatch(/^acme-names · NAMES_0_3: \d+ vectors? passed, \d+ skipped$/)
  })

  it('grants a use nothing: a page that asks for a code gets null, as at install', async () => {
    const root = pagesCopy()
    write(root, 'resolver.js', readFileSync(join(PAGES, 'site', 'resolver.js'), 'utf8').replace('async resolve (context, name) {', "async resolve (context, name) {\n      if (await context.use('IPFS_0_1') !== null) throw Object.assign(new Error('a use was granted'), { code: 'unavailable' })"))
    const ran = await run(root, NO_ENV, 'test')
    expect(ran.code).toBe(0)
    expect(ran.out[0]).toMatch(/^acme-names · NAMES_0_3: \d+ vectors? passed/)
  })
})

describe('test on a project that fails a vector', () => {
  it('prints exactly the line the browser logs, which the host\'s own report formats, and exits 1', async () => {
    const root = pagesCopy()
    write(root, 'resolver.js', ANSWERS_EVERYTHING)
    const { format } = await direct(root)
    expect(format).toBe('[integrations] Acme names failed its tests for NAMES_0_3: resolve answered, expected invalid')
    const ran = await run(root, NO_ENV, 'test')
    expect(ran.code).toBe(1)
    expect(ran.err).toEqual([])
    expect(ran.out[0]).toBe(format)
    expect(ran.out[1]).toBe(words.testSummary(1, 1, 0, 1, 1))
  })

  it('runs the vectors that need the network only with --live, as the browser leaves them out of an install', async () => {
    const root = pagesCopy()
    write(root, 'resolver.js', WRONG_RECORD)
    expect((await run(root, NO_ENV, 'test')).code).toBe(0)
    const { format } = await direct(root, true)
    expect(format).toMatch(/^\[integrations\] Acme names failed its tests for NAMES_0_3: resolve the answer breaks the declared shape: result\.records\[0\]\.type/)
    const ran = await run(root, NO_ENV, 'test', '--live')
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([format, words.testSummary(1, 1, 1, 0, 1)])
  })

  it('says a code the page never provided, in the same words', async () => {
    const root = pagesCopy()
    write(root, 'resolver.js', '// provides nothing\n')
    const { format } = await direct(root)
    expect(format).toMatch(/^\[integrations\] Acme names failed its tests for NAMES_0_3: resolve rejected with unavailable/)
    expect((await run(root, NO_ENV, 'test')).out[0]).toBe(format)
  })

  it('names the script and the position when the page throws as it loads, and what the page logged', async () => {
    const root = pagesCopy()
    write(root, 'resolver.js', "console.error('about to fail')\nthrow new Error('boom')\n")
    const ran = await run(root, NO_ENV, 'test')
    expect(ran.code).toBe(1)
    expect(ran.out[0]).toMatch(/^acme-names: names\.html failed to load: boom \(resolver\.js:2:\d+\)$/)
    expect(ran.out[1]).toBe(words.testLog('error', 'about to fail'))
    expect(ran.out[2]).toMatch(/ · 1 failure$/)
  })

  // In the test runner a module is run by Vite's own runner, which on Windows names it as C:/…, where Node names it by its file URL.
  it.skipIf(process.platform === 'win32')('names a module script too, by the file it was imported from', async () => {
    const root = pagesCopy()
    write(root, 'names.html', '<!doctype html>\n<script type="module" src="./resolver.js"></script>\n')
    write(root, 'resolver.js', 'export const a = 1\nthrow new Error("module boom")\n')
    expect((await run(root, NO_ENV, 'test')).out[0]).toMatch(/failed to load: module boom \(resolver\.js:2:\d+\)$/)
  })
})

describe('test --code and --entry', () => {
  it('runs one code of the entries, and refuses a code none of them provides with exit 2', async () => {
    const one = await run(PAGES, NO_ENV, 'test', '--code', 'NAMES_0_3')
    expect(one).toEqual(await run(PAGES, NO_ENV, 'test'))
    expect(await run(PAGES, NO_ENV, 'test', '--code', 'ETH_0_1')).toEqual({ code: 2, out: [], err: [words.usageError(words.testUnknownCode('ETH_0_1', ['NAMES_0_3']))] })
  })

  it('runs one entry of several, and refuses an id the manifest does not declare with exit 2', async () => {
    const root = projectOf([
      { ...FIXTURE_ENTRY, id: 'first' },
      { ...FIXTURE_ENTRY, id: 'second', namespaces: ['.other'] }
    ], {
      'names.html': '<script src="resolver.js"></script>',
      'resolver.js': readFileSync(join(PAGES, 'site', 'resolver.js'), 'utf8')
    })
    const both = await run(root, NO_ENV, 'test')
    expect(both.out.filter((line) => line.includes(' · NAMES_0_3: ')).map((line) => line.split(' · ')[0])).toEqual(['first', 'second'])
    const second = await run(root, NO_ENV, 'test', '--entry', 'second')
    expect(second.code).toBe(0)
    expect(second.out.filter((line) => line.includes(' · NAMES_0_3: ')).map((line) => line.split(' · ')[0])).toEqual(['second'])
    expect(await run(root, NO_ENV, 'test', '--entry', 'third')).toEqual({ code: 2, out: [], err: [words.usageError(words.testUnknownEntry('third', ['first', 'second']))] })
  })

  it('refuses an option that needs a value, and a switch given one', async () => {
    expect((await run(PAGES, NO_ENV, 'test', '--code')).code).toBe(2)
    expect((await run(PAGES, NO_ENV, 'test', '--live=1')).code).toBe(2)
  })
})

describe('test on entries that have no page to run', () => {
  it('says what loads a component, in the words of the targeted Orivon, and data and an extension have nothing to run, and exits 0', async () => {
    const root = projectOf([
      { type: 'name-resolution', id: 'wasm-names', name: 'Wasm names', namespaces: ['.wasm'], hosting: 'component', module: 'names.wasm', hash: 'a'.repeat(64) },
      { type: 'web3-score', id: 'scores', name: 'Scores', hosting: 'data' },
      { type: 'extension', id: 'ext', name: 'Ext', crx: 'ext.crx' }
    ])
    const latest = loadCompat().at(-1) as CompatEntry
    const ran = await run(root, NO_ENV, 'test')
    expect(ran).toEqual({
      code: 0,
      out: [words.testComponent('wasm-names', latest.developerMode === true), words.testNothingToRun('scores', 'data'), words.testNothingToRun('ext', 'extension'), words.testSummary(3, 0, 0, 0, 0)],
      err: []
    })
    const parsed = parseArgs('test', [], spec)
    if (!parsed.ok) throw new Error(parsed.message)
    const firstLine = async (developerMode: boolean): Promise<string | undefined> => {
      const out: string[] = []
      await testRun(parsed.parsed, { cwd: root, env: NO_ENV, out: (line) => out.push(line), err: () => undefined }, [{ ...latest, developerMode }])
      return out[0]
    }
    expect(await firstLine(false)).toBe('wasm-names: component, which only the browser runs, and the targeted Orivon has no Unpacked integrations: orivon-sdk dev --recipe prints the from-source steps')
    expect(await firstLine(true)).toBe('wasm-names: component, turn on "Unpacked integrations" (Settings > Developer), then Integrations > Unpacked > Add folder..., to test it')
  })

  it('fails an entry hosted as a page with no entry, and a type the targeted Orivon does not know', async () => {
    const root = projectOf([
      { type: 'name-resolution', id: 'no-page', name: 'No page', namespaces: ['.x'] },
      { type: 'telepathy', id: 'odd', name: 'Odd' }
    ])
    const ran = await run(root, NO_ENV, 'test')
    expect(ran.code).toBe(1)
    expect(ran.out[0]).toBe(words.testNoPage('no-page'))
    expect(ran.out[1]).toBe(words.testTypeUnknown('odd', 'telepathy', nameOf(loadCompat().at(-1) as CompatEntry)))
  })

  it('has nothing to test in a manifest that declares no integrations, which is no failure, and fails a project that is not one', async () => {
    expect(await run(project({ 'index.html': 'x' }), NO_ENV, 'test')).toEqual({ code: 0, out: [words.testNoIntegrations], err: [] })
    expect(await run(temporary(), NO_ENV, 'test')).toEqual({ code: 1, out: [`problem orivon.json: ${words.projectNoFile}`], err: [] })
  })
})

describe('test on a code the site defines itself', () => {
  const base = OFFICIAL_MODULES.find((module) => module.code === 'BTC_PRICE_0_1') as unknown as Record<string, unknown>
  const text = JSON.stringify({ ...base, code: 'PRICE_0_1@acme.example' })
  const entries = [
    { type: 'standard', id: 'price-standard', name: 'Price', code: 'PRICE_0_1@acme.example', module: 'price.json', hash: createHash('sha256').update(text).digest('hex') },
    { type: 'network-node', id: 'price', name: 'Price', codes: ['PRICE_0_1@acme.example'], entry: 'price.html' }
  ]
  const files = {
    'price.json': text,
    'price.html': '<script src="price.js"></script>',
    'price.js': "window.orivonIntegration.provide('PRICE_0_1@acme.example', { price: async () => ({ price: '1', at: 1, sources: 1 }) })"
  }

  it('tests it against the module the site ships, as the browser does once that module is held', async () => {
    const ran = await run(projectOf(entries, files), NO_ENV, 'test')
    expect(ran.out[0]).toBe(words.testNothingToRun('price-standard', 'data'))
    expect(ran.out[1]).toMatch(/^price · PRICE_0_1@acme\.example: 1 vector passed, 1 skipped$/)
    expect(ran.code).toBe(0)
  })

  it('fails a module that is not one, naming the file and the first reason', async () => {
    const ran = await run(projectOf(entries, { ...files, 'price.json': '{"format": "nonsense"}' }), NO_ENV, 'test')
    expect(ran.code).toBe(1)
    expect(ran.out[0]).toMatch(/^price-standard: price\.json is not a valid standard: /)
  })

  it('fails a module of another code than its entry declares, in the words the browser refuses it with', async () => {
    const ran = await run(projectOf(entries, { ...files, 'price.json': JSON.stringify({ ...base, code: 'PRICE_0_2@acme.example' }) }), NO_ENV, 'test')
    expect(ran.code).toBe(1)
    expect(ran.out[0]).toBe(words.testStandardRefused('price-standard', 'price.json defines PRICE_0_2@acme.example, and the site declared PRICE_0_1@acme.example.'))
  })
})
