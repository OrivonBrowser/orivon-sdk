// What docs/site-manifest.md promises about a site's manifest and about `orivon-site`, held to the files that define them: the capability
// keys are the compatibility table's, every value the page shows is one the schema and `check` accept, the grant kinds, the `orivon.*`
// members and the quoted sentences are the contracts' and the words', and the package has the exports and the four answers the page lists.
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { loadCompat } from '../packages/sdk/src/compat.ts'
import { HELP_ROWS } from '../packages/sdk/src/words/cli.ts'
import { declares, serverOf } from '../packages/sdk/src/rules/reach-net.ts'
import * as words from '../packages/sdk/src/words.ts'
import { REPO_ROOT } from './lib.ts'
import { MANIFEST_SCHEMA_FILE } from './sync/gen-manifest-schema.ts'
import { schemaProblems } from './sync/schema-validate.ts'
import type { Schema } from './sync/ts-schema.ts'
import { cleanUp, code, fences, page, read, rows, runCheck, section, sitePage } from './docs-site-support.ts'

// A few tests start the executable, so a loaded machine needs more than the default wait.
vi.setConfig({ testTimeout: 300_000 })

const BASE = { orivonApiVersion: 0, id: 'com.acme.shop', name: 'Acme shop', version: '0.1.0', entry: 'index.html' }

/** The contracts, as one text with each comment's margin removed, so a sentence a comment wraps reads as one line. */
let contracts = ''
let schema: Schema
let table: string[][] = []
let compat: { capabilitiesShape?: { keys: string[] } }

beforeAll(async () => {
  const folder = 'packages/contracts/src'
  const names = (await readdir(join(REPO_ROOT, folder))).filter((name) => name.endsWith('.ts')).sort()
  contracts = (await Promise.all(names.map((name) => read(`${folder}/${name}`)))).join('\n').replace(/\n\s*\*\s?/g, ' ').replace(/\s+/g, ' ')
  schema = JSON.parse(await read(MANIFEST_SCHEMA_FILE)) as Schema
  table = rows(section(await page('site-manifest'), 'Capabilities'))
  compat = loadCompat().at(-1) ?? {}
})

afterAll(cleanUp)

/** The members a block of the contracts' manifest declares: `export interface <name> {` up to its closing brace. */
async function members (name: string): Promise<string[]> {
  const text = await read('packages/contracts/src/manifest.ts')
  const start = text.indexOf(`export interface ${name} {`)
  const block = text.slice(start, text.indexOf('\n}', start))
  return [...block.matchAll(/^ {2}readonly (\w+)\?: /gm)].map((match) => match[1] as string)
}

describe('site-manifest.md, the capabilities', () => {
  it('has a row for each key the newest compatibility entry records, in its order, and no other', () => {
    expect(table.map((row) => code(row[0]))).toEqual(compat.capabilitiesShape?.keys)
  })

  it('shows a value for each key that the manifest schema accepts', () => {
    for (const row of table) {
      const value = JSON.parse(code(row[1])) as unknown
      expect(schemaProblems(schema, { ...BASE, capabilities: { [code(row[0])]: value } }), code(row[0])).toEqual([])
    }
  })

  it('has `check` accept all of those values at once, and says what it does not read: keys only', async () => {
    const capabilities = Object.fromEntries(table.map((row) => [code(row[0]), JSON.parse(code(row[1])) as unknown]))
    const ran = await runCheck({ 'index.html': sitePage() }, { capabilities })
    expect(ran.out.filter((line) => /^problem /.test(line))).toEqual([])
    expect(ran.code).toBe(0)
  })

  it('says `clipboard` is the one key the contracts declare and the browser refuses, and lists the kinds the other grants are named with', async () => {
    const text = await page('site-manifest')
    expect((await members('Capabilities')).filter((key) => !compat.capabilitiesShape?.keys.includes(key))).toEqual(['clipboard'])
    expect(text).toContain('`clipboard` is declared in the contracts and the browser refuses it')
    const manifest = await read('packages/contracts/src/manifest.ts')
    const kinds = [...(/export type CapabilityKind =([\s\S]*?)(?:\n\n|$)/.exec(manifest)?.[1] ?? '').matchAll(/\| '([a-z.]+)'/g)].map((match) => match[1])
    const listed = [...(/takes the kind a grant is named with: ([^\n]*)\./.exec(text)?.[1] ?? '').matchAll(/`([a-z.]+)`/g)].map((match) => match[1])
    expect(listed).toEqual(kinds.filter((kind) => kind !== 'clipboard.read'))
  })

  it('backs each row of the table with a sentence of the contracts about that key', async () => {
    const said: Record<string, string[]> = {
      net: ['DECLARED BY THE APP, SHOWN AT GRANT TIME, ENFORCED BY THE BROKER'],
      fs: ['ENFORCED, not advisory', 'as `FsCapability.quotaBytes` already is'],
      id: ['Curve names the app may pass to `orivon.id.publicKey`/`sign`'],
      web: ['an empty document at an origin the app names', 'a site shown inside the app\'s own page'],
      secrets: ['An origin-bound encrypt/decrypt pair backed by the OS keyring'],
      media: ['Camera, microphone and/or screen capture', '`true` is the only value the loader accepts'],
      trust: ['What the Web3 Score providers the person has on say about other sites'],
      fetch: ['Read any address the way a tab loads it, with `orivon.fetch`', '"fetch": {}'],
      integrations: ['Which packages and integrations are installed in this browser', '`list: true` is the only value the loader accepts'],
      install: ['This computer\'s id for this site alone', '`id: true` is the only value the loader accepts'],
      devices: ['USB HID devices, bounded by filters; each device is still asked'],
      resources: ['Files open at once, for the whole site', 'each takes any positive whole number'],
      protocols: ['Schemes the shell may route to this app']
    }
    expect(Object.keys(said)).toEqual(table.map((row) => code(row[0])))
    for (const [key, sentences] of Object.entries(said)) for (const sentence of sentences) expect(contracts, `${key}: ${sentence}`).toContain(sentence)
    expect(table.map((row) => row[2]).join('\n')).toContain('the quota is shown to the person and enforced')
    expect(table.find((row) => code(row[0]) === 'media')?.[1]).toBe('`{ "camera": true }`')
  })

  it('refuses a value the schema does not accept, so that "the schema checks values" holds', () => {
    expect(schemaProblems(schema, { ...BASE, capabilities: { fs: { quotaBytes: 'plenty' } } })).toEqual(['$.capabilities.fs.quotaBytes must be number'])
    expect(schemaProblems(schema, { ...BASE, capabilities: { media: { camera: false } } })).not.toEqual([])
  })

  it('names only orivon.* members that exist, and the calls under them', async () => {
    const text = await page('site-manifest')
    const orivon = await read('packages/contracts/src/capability-api.ts')
    const top = [...(/export interface Orivon \{([\s\S]*?)\n\}/.exec(orivon)?.[1] ?? '').matchAll(/^ {2}readonly (\w+):/gm)].map((match) => match[1])
    const found = [...text.matchAll(/`orivon\.(?!json)(\w+)(?:\.(\w+))?/g)]
    expect(found.length).toBeGreaterThan(8)
    for (const [all, first, call] of found) {
      expect(top, all).toContain(first)
      if (call !== undefined) expect(contracts, all).toMatch(new RegExp(`\\b${call}\\(`))
    }
  })

  it('quotes the contracts for what the person is asked, and for the answer a request gets', async () => {
    const text = await page('site-manifest')
    for (const sentence of ['one switch per capability', "OMITTED MEANS `'all-or-nothing'`", 'Resolves false if declined or not declared', 'which one is shared is chosen by the person in Orivon\'s picker each time', 'The person is asked for EACH specific device', 'the person chooses, per scheme, which app a link opens in', '`\'unavailable\'` while the person has usage statistics off']) expect(contracts, sentence).toContain(sentence)
    const person = section(text, 'What the person decides')
    for (const word of ['one switch for each capability', 'Settings, Web3sites', '`all-or-nothing`', '`per-capability`', 'the screen to share each time', 'each USB device on its own', 'per scheme']) expect(person, word).toContain(word)
    expect(words.devSiteFolder('site', 4780)).toContain('asks once and lets the page use what its manifest declares until Orivon closes')
    expect(person).toContain('asks once and lets the page use what its manifest declares until Orivon closes')
  })
})

describe('site-manifest.md, the file and its fields', () => {
  it('shows an example manifest with the fields it describes, that the schema and `check` accept', async () => {
    const text = await page('site-manifest')
    const example = JSON.parse(fences(text).find((block) => block.lang === 'json')?.body as string) as Record<string, unknown>
    expect(Object.keys(example)).toEqual(rows(section(text, 'The fields')).map((row) => code(row[0])))
    expect(schemaProblems(schema, example)).toEqual([])
    const ran = await runCheck({ 'index.html': sitePage() }, { manifest: example })
    expect(ran.out.filter((line) => /^(?:problem|warning) /.test(line))).toEqual([])
  })

  it('requires `capabilities` and the version of the API, as the page says, and `check` says each', async () => {
    const text = section(await page('site-manifest'), 'The fields')
    expect(text).toContain('| `orivonApiVersion` | `0`, exactly |')
    expect(words.apiVersion(1)).toBe('orivonApiVersion must be exactly 0, got 1')
    expect(text).toContain('| `capabilities` | Required: `{}` for a site that asks for nothing |')
    const { capabilities: _left, ...without } = BASE as Record<string, unknown>
    expect(schemaProblems(schema, without)).toContain('$.capabilities is required')
    expect(schemaProblems(schema, { ...BASE, capabilities: {} })).toEqual([])
  })

  it('names the checks of the CLI that the intro and the file section rely on', async () => {
    const text = await page('site-manifest')
    expect(HELP_ROWS.find(([usage]) => usage.startsWith('check '))?.[0]).toContain('--target <commit|version>')
    expect(text).toContain('`orivon-sdk check --target <commit|version>` checks against another')
    expect(words.buildAllFit(1)).toContain('with the link to the manifest written')
    expect(words.pageNoManifestLink('<link>')).toContain("Orivon reads a site's manifest only after it sees that link in a page")
    expect(text).toContain('Orivon reads it only after a page links it')
    const cli = await page('cli-site')
    expect(cli).toContain('The manifest keys beside it (`name` here, `capabilities` and the rest) are the site\'s manifest')
    expect(cli).toContain('(`<out>` for a project with a `build`, else `site`)')
    expect(await page('manifest')).toContain('is the identity of the folder everywhere')
    expect(await page('manifest')).toContain('Any byte changed in a listed file changes it')
    expect(text).toContain('identifies this exact folder (one changed byte changes it)')
  })

  it('says what writes the manifest into the site, as `build` and `hash` do', async () => {
    const text = section(await page('site-manifest'), 'The file')
    const cli = await page('cli-site')
    for (const phrase of ['`orivon.json` must not have `assets`', 'the manifest composed from `orivon.json`; `hash`', 'It replaces `<out>`']) expect(cli, phrase).toContain(phrase)
    for (const phrase of ['without `$schema` or a key of the SDK', 'adds `assets` and writes `.well-known/orivon-ddoc.json`', 'must not hold one', 'the next build replaces the folder']) expect(text, phrase).toContain(phrase)
    const tag = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
    expect(text).toContain(tag)
    expect((await runCheck({ 'index.html': '<!doctype html>\n<title>x</title>\n' })).out.some((line) => line.startsWith('hint index.html: ') && line.includes(`has no ${tag}`))).toBe(true)
  })

  it('holds the id to the lengths and the characters `check` and `pack` hold it to, and quotes the contracts for what Orivon does with it', async () => {
    const text = section(await page('site-manifest'), 'The fields')
    const long = await runCheck({ 'index.html': sitePage() }, { manifest: { id: 'a'.repeat(256) } })
    expect(long.out.some((line) => line.includes('id must be 1-255 characters'))).toBe(true)
    expect(text).toContain('1 to 255 characters')
    expect(words.packName('a', 'b')).toContain('use letters, digits and . _ + - only')
    expect(text).toContain('use letters, digits and . _ + - only')
    for (const sentence of ['is replaced by the origin\'s host, reversed (`org.uniswap.app` for `app.uniswap.org`)', 'is shown as verified', 'marks this as merely claimed', 'an update below the highest version ever installed is rejected']) expect(contracts, sentence).toContain(sentence)
    for (const phrase of ['`org.uniswap.app` for `app.uniswap.org`', 'as verified', 'marks `name` as claimed', 'below the highest it has installed']) expect(text, phrase).toContain(phrase)
  })

  it('writes a host pattern as `check` reads it: a name, `*` or `*.` before a domain, a port that is one number, a range or `*`', async () => {
    const text = section(await page('site-manifest'), 'Other servers')
    const server = (address: string) => serverOf(address) as NonNullable<ReturnType<typeof serverOf>>
    expect(declares(['api.acme.dev:443'], server('https://api.acme.dev/x'), [])).toBe(true)
    expect(declares(['*:*'], server('https://api.acme.dev/x'), [])).toBe(true)
    expect(declares(['*.acme.dev:443'], server('https://cdn.acme.dev/'), [])).toBe(true)
    expect(declares(['*.acme.dev:443'], server('https://a.b.acme.dev/'), [])).toBe(true)
    expect(declares(['*.acme.dev:443'], server('https://acme.dev/'), [])).toBe(false)
    expect(declares(['x.acme.dev:8000-8999'], server('https://x.acme.dev:8500/'), [])).toBe(true)
    expect(declares(['x.acme.dev:*'], server('https://x.acme.dev:8500/'), [])).toBe(true)
    for (const phrase of ['`*.acme.dev` matches `cdn.acme.dev` and `a.b.acme.dev`, never `acme.dev`', 'a range such as `8000-8999`', 'or `*`']) expect(text, phrase).toContain(phrase)
  })

  it('says a port Orivon keeps closed to `*` and to a range is declared only by a pattern that writes it as one number, lists the ports the newest Orivon records, and `check` warns of an address on one that only a wildcard declares', async () => {
    const text = section(await page('site-manifest'), 'Other servers')
    const reserved = loadCompat().at(-1)?.reservedPorts ?? []
    expect(reserved).toContain(6697)
    expect(text).toContain(`${reserved.slice(0, -1).join(', ')} and ${String(reserved.at(-1))}`)
    expect(text).toContain('is declared only by a pattern that writes it as one number, such as `*:6697`')
    const html = sitePage('', '<img src="https://chat.acme.dev:6697/logo.png">')
    const warned = async (pattern: string): Promise<string[]> => (await runCheck({ 'index.html': html }, { capabilities: { net: { https: { connect: [pattern] } } } })).out.filter((line) => line.startsWith('warning ') && line.includes('chat.acme.dev:6697'))
    for (const pattern of ['*:*', '*:6660-6699', '*.acme.dev:*', 'chat.acme.dev:*']) expect(await warned(pattern), pattern).toHaveLength(1)
    for (const pattern of ['*:6697', '*.acme.dev:6697', 'chat.acme.dev:6697']) expect(await warned(pattern), pattern).toEqual([])
  })

  it('says `*` is any name or public address and never this computer or a private address, and `check` warns of an image from one that only a wildcard declares', async () => {
    const text = section(await page('site-manifest'), 'Other servers')
    expect(text).toContain('`*`, which is any name or public address, never this computer or a private address')
    const html = sitePage('', '<img src="https://localhost/a.png"><img src="https://192.168.1.5/b.png">')
    const warned = async (...patterns: string[]): Promise<string[]> => (await runCheck({ 'index.html': html }, { capabilities: { net: { https: { connect: patterns } } } })).out.filter((line) => line.startsWith('warning ') && /loads from the server (localhost|192\.168\.1\.5):443,/.test(line))
    for (const pattern of ['*:443', '*:*', '*.acme.dev:*']) expect(await warned(pattern), pattern).toHaveLength(2)
    expect(await warned('*:*', 'localhost:443')).toHaveLength(1)
    expect(await warned('localhost:443', '192.168.1.5:443')).toEqual([])
  })

  it('says a `*` anywhere else, and a `*.` before a public suffix, an address or a name of one label, is a problem, and `check` says so', async () => {
    const text = section(await page('site-manifest'), 'Other servers')
    const ran = await runCheck({ 'index.html': sitePage() }, { capabilities: { net: { https: { connect: ['*.acme.dev:443', 'a.*.acme.dev:443', '*.co.uk:443', '*.github.io:443', '*.93.184.216.34:443', '*.localhost:443'] } } } })
    expect(ran.code).toBe(1)
    expect(ran.out.filter((line) => line.startsWith('problem ')).map((line) => /connect\[(\d)\]/.exec(line)?.[1])).toEqual(['1', '2', '3', '4', '5'])
    for (const phrase of ['A `*` anywhere else is a problem', '`*.` before a public suffix (`*.co.uk`, `*.github.io`), an address or a name of one label', '`check` names the line and what to write instead']) expect(text, phrase).toContain(phrase)
  })
})

describe('site-manifest.md, orivon-site', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('lists the exports of the package, and no other', async () => {
    const exported = Object.keys(await import('../packages/site/src/index.js')).sort()
    const text = section(await page('site-manifest'), 'In the page')
    expect(rows(text).map((row) => /^`(\w+)/.exec(row[0] as string)?.[1]).sort()).toEqual(exported)
  })

  it('reads each of the four answers of `siteState` as the page says', async () => {
    const { siteState } = await import('../packages/site/src/index.js')
    const refuse = (errorCode: string) => ({ version: 0, app: { manifest: () => Promise.reject({ name: 'OrivonError', code: errorCode }) } })
    expect(await siteState()).toBe('absent')
    vi.stubGlobal('orivon', { version: 0, app: { manifest: () => Promise.resolve({}) } })
    expect(await siteState()).toBe('registered')
    vi.stubGlobal('orivon', refuse('internal'))
    expect(await siteState()).toBe('unregistered')
    vi.stubGlobal('orivon', refuse('denied'))
    expect(await siteState()).toBe('refused')
  })

  it('lists the four answers, marks the reading of `unregistered` provisional and says why', async () => {
    const text = await page('site-manifest')
    const start = text.indexOf('| `siteState()` | The page is |')
    const table = rows(text.slice(start)).map((row) => code(row[0]))
    expect(table).toEqual(['absent', 'registered', 'unregistered', 'refused'])
    expect(contracts).toContain("An app is not meant to meet it, except in one case that is PROVISIONAL: `orivon.app.manifest()` from a page whose origin has no registered manifest (an ordinary tab) rejects `'internal'`.")
    expect(contracts).toContain("until then an app must not switch on `'internal'` for it.")
    expect(text).toContain('`unregistered` is read from a rejection with the code `internal`, the one case the contracts name as provisional and tell an app not to switch on')
    expect(text).toContain('*provisional*')
  })

  it('shows the three store examples as the package README has them', async () => {
    const readme = await read('packages/site/README.md')
    const examples = fences(await page('site-manifest')).filter((block) => block.lang === 'js')
    expect(examples).toHaveLength(3)
    for (const { body } of examples) expect(readme, body.split('\n')[0]).toContain(body)
  })

  it('says the package is on npm, and how a project takes it', async () => {
    const text = await page('site-manifest')
    expect(await read('packages/site/README.md')).toContain('The package is on npm: `npm install orivon-site`')
    expect(text).toContain('It is on npm: a project with a framework installs it with `npm install orivon-site`, and the `site` template copies it to `site/vendor/orivon-site.js`')
    expect(await read('templates/site/README.md')).toContain('| `site/vendor/orivon-site.js` | the runtime of `orivon-site`, copied in by `init`')
    expect(await read('templates/site/README.md')).toContain('`npm install --save-dev orivon-site`')
    expect(contracts).toContain('a URL whose scheme the manifest declares in `protocols` and that the person chose to open here')
  })
})
