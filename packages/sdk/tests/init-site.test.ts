// `init` with no `--template`, in a project that already has a package.json: the framework it detects, the `orivon.json` it
// writes, what it prints, and what it never touches.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { VISITOR_FILES, visitorBytes, visitorSettingsOf, visitorTags } from '../src/bundle/visitor.ts'
import { FRAMEWORKS } from '../src/frameworks.ts'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import { NO_DETECTION, composeManifest } from '../src/manifest/compose.ts'
import { DEFAULT_SETTINGS, loadProject, parseProjectText } from '../src/project.ts'
import type { Project, ProjectSettings } from '../src/project.ts'
import { capabilitiesRule } from '../src/rules/capabilities.ts'
import { apiVersionRule, entryRule, idRule, nameRule, versionRule } from '../src/rules/root.ts'
import { listTemplates } from '../src/scaffold.ts'
import { manifestTextOf } from '../src/site-project.ts'
import { schemaProblems } from '../../../scripts/sync/schema-validate.ts'
import type { Schema } from '../../../scripts/sync/ts-schema.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { INVITE_FILES, INVITE_LINE, STATE_IGNORE, invited } from './init-invite-support.ts'
import { context } from './support.ts'

const TREES = fileURLToPath(new URL('./fixtures/frameworks/', import.meta.url))
const SCHEMA = JSON.parse(readFileSync(fileURLToPath(new URL('../../contracts/manifest.schema.json', import.meta.url)), 'utf8')) as Schema
const NO_ENV = { PATH: '/nonexistent' }

interface Result {
  code: number
  out: string[]
  err: string[]
  questions: string[]
}

/** The tree `name` copied into a new folder, where `init` may write. */
function copyOf (name: string): string {
  const root = temporary()
  cpSync(join(TREES, name), root, { recursive: true })
  return root
}

async function init (cwd: string, argv: string[] = [], options: { answers?: string[], scripted?: boolean } = {}): Promise<Result> {
  const out: string[] = []
  const err: string[] = []
  const questions: string[] = []
  const queue = [...(options.answers ?? [])]
  const io: Io = { cwd, env: NO_ENV, out: (line) => out.push(line), err: (line) => err.push(line) }
  if (options.answers !== undefined || options.scripted === true) {
    io.ask = async (question) => { questions.push(question); return queue.shift() }
    if (options.scripted === true) io.scripted = true
  }
  const code = await main(['init', ...argv], io)
  return { code, out, err, questions }
}

const json = (root: string, file: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, file), 'utf8')) as Record<string, unknown>

/** The manifest `build` composes for the project at `root`, from its `orivon.json` and `package.json`. */
const composedOf = (root: string): Record<string, unknown> => composeManifest(loadProject(root).project as Project, NO_DETECTION).manifest as unknown as Record<string, unknown>

function configOf (root: string): ProjectSettings {
  const parsed = parseProjectText(readFileSync(join(root, 'orivon.json'), 'utf8'))
  expect(parsed.findings).toEqual([])
  return parsed.settings as ProjectSettings
}

/** Every file under `root` with its bytes, so a run can be compared with what was there before it. */
function snapshot (root: string, at = ''): Record<string, string> {
  const found: Record<string, string> = {}
  for (const entry of readdirSync(join(root, at))) {
    const path = at === '' ? entry : `${at}/${entry}`
    if (statSync(join(root, path)).isDirectory()) Object.assign(found, snapshot(root, path))
    else found[path] = readFileSync(join(root, path), 'utf8')
  }
  return found
}

/** What the rules of the manifest root find in `manifest`, over a site folder that holds an index.html. */
function rootFindings (manifest: Record<string, unknown>): string[] {
  const ctx = context(manifest, { 'index.html': '<!doctype html>' })
  return [apiVersionRule, idRule, nameRule, versionRule, entryRule, capabilitiesRule].flatMap((rule) => rule(ctx).map((finding) => finding.what))
}

const row = (id: string): (typeof FRAMEWORKS)[number] => FRAMEWORKS.find((one) => one.id === id) as (typeof FRAMEWORKS)[number]

describe('init in a project, with a framework it knows', () => {
  it('writes orivon.json, and says what it found, what it wrote, the two lines of advice and the next three commands', async () => {
    const root = copyOf('astro')
    const ran = await init(root)
    expect(ran.err).toEqual([])
    expect(ran.code).toBe(0)
    expect(ran.out).toEqual([
      words.initDetected('Astro', words.initByDependency('astro')),
      words.initWroteSite(['orivon.json']),
      INVITE_LINE,
      words.initBuildLine('astro build', 'dist'),
      words.initDevLine('astro dev', 'http://localhost:4321'),
      words.initDevServes(4780),
      words.initAddressesLine(words.ADDRESSES_FROM_ROOT),
      words.initRoutingLine(row('astro').routing),
      ...words.initNextSite(true)
    ])
    expect(words.initNextSite(true)).toEqual(['Next:', '  orivon-sdk build', '  orivon-sdk check', '  orivon-sdk dev'])
    expect(readFileSync(join(root, 'orivon.json'), 'utf8')).toBe(`${JSON.stringify({
      framework: 'astro',
      build: { command: 'astro build', output: 'dist' },
      start: { command: 'astro dev', url: 'http://localhost:4321' },
      gate: invited('astro-app')
    }, null, 2)}\n`)
    expect(composedOf(root)).toMatchObject({ orivonApiVersion: 0, name: 'astro-app', version: '0.0.1', entry: 'index.html', capabilities: {} })
  })

  it('writes the framework alone for a Vite project, which the SDK builds itself, and the manifest still composes from package.json', async () => {
    const root = copyOf('vite')
    const ran = await init(root)
    expect(ran.out).toEqual([
      words.initDetected('Vite', words.initByDependency('vite')),
      words.initWroteSite(['orivon.json']),
      INVITE_LINE,
      words.initAddressesLine(words.ADDRESSES_FROM_ROOT),
      words.initRoutingLine(words.fwViteRouting),
      ...words.initNextSite(true)
    ])
    expect(readFileSync(join(root, 'orivon.json'), 'utf8')).toBe(`${JSON.stringify({ framework: 'react', gate: invited('shop-site') }, null, 2)}\n`)
    expect(composedOf(root)).toMatchObject({ orivonApiVersion: 0, name: 'shop-site', version: '1.2.0', entry: 'index.html', capabilities: {} })
  })

  it('writes an orivon.json that the reader accepts and that composes a manifest the root rules accept, for each row with a tree', async () => {
    for (const one of FRAMEWORKS) {
      const root = copyOf(one.id)
      const ran = await init(root)
      expect([one.id, ran.err, ran.code]).toEqual([one.id, [], 0])
      const config = configOf(root)
      const manifest = one.build === undefined ? json(root, `${config.site}/.well-known/orivon.json`) : composedOf(root)
      expect([one.id, rootFindings(manifest)]).toEqual([one.id, []])
      expect([one.id, schemaProblems(SCHEMA, manifest)]).toEqual([one.id, []])
      expect(ran.out[0]?.startsWith(words.initDetected(one.name, '').replace(/\)$/, '')), `${one.id} says which row it took`).toBe(true)
      expect(ran.out.filter((line) => line.startsWith('For a static site')), `${one.id} says what writes its static site when its row has it`).toEqual(one.staticSite === undefined ? [] : [words.initStaticLine(one.staticSite)])
      expect(ran.out.filter((line) => line.startsWith('Addresses: ')), `${one.id} says one sentence of addresses`).toEqual([words.initAddressesLine(one.build === undefined ? one.underPath : words.ADDRESSES_FROM_ROOT)])
      expect(ran.out.some((line) => line.startsWith('For relative')), `${one.id} prints no setting for relative addresses`).toBe(false)
      expect(ran.out.filter((line) => line.startsWith('Repeatable builds: ')), `${one.id} says what makes its builds repeat when its row has it, and prints nothing more when it has none`).toEqual(one.repeatable === undefined ? [] : [words.initRepeatableLine(one.repeatable)])
      expect(ran.out).toContain(words.initRoutingLine(one.routing))
      expect(ran.out.includes(words.initUnconfirmed(one.name)), `${one.id} says so when its row is unconfirmed`).toBe(!one.confirmed)
    }
  })

  it('prints the line of repeatable builds for Next.js, Nuxt and SvelteKit right after the line of routing, naming the page, and none for a row whose builds repeat', async () => {
    for (const id of ['next', 'nuxt', 'sveltekit']) {
      const ran = await init(copyOf(id))
      const sentence = row(id).repeatable as string
      const at = ran.out.indexOf(words.initRoutingLine(row(id).routing))
      expect(ran.out[at + 1], id).toBe(words.initRepeatableLine(sentence))
      expect(ran.out[at + 1], id).toContain('docs/site-repeatable-builds.md of the SDK')
      expect(ran.out[at + 2], `${id} goes on to what it did`).not.toMatch(/^Repeatable builds: /)
    }
    for (const id of ['vite', 'astro', 'angular', 'plain']) expect((await init(copyOf(id))).out.some((line) => line.startsWith('Repeatable builds: ')), id).toBe(false)
  })

  it('writes what the row says for a framework whose build names a project or an entry: Angular from angular.json, Parcel from the file it finds', async () => {
    const angular = copyOf('angular')
    await init(angular)
    expect(configOf(angular).build).toEqual({ command: 'ng build', output: 'dist/demo-app/browser' })
    expect(configOf(angular).start).toEqual({ command: 'ng serve', url: 'http://localhost:4200' })
    const parcel = copyOf('parcel')
    await init(parcel)
    expect(configOf(parcel).build).toEqual({ command: 'parcel build src/index.html', output: 'dist' })
    expect(configOf(parcel).port).toBe(4780)
  })

  it('moves out aside when the framework writes its own output inside dist, as Angular does, and keeps dist for one that writes dist itself', async () => {
    const root = copyOf('angular')
    writeFileSync(join(root, '.gitignore'), 'node_modules\n')
    const ran = await init(root)
    expect(ran.code).toBe(0)
    expect(configOf(root)).toMatchObject({ build: { command: 'ng build', output: 'dist/demo-app/browser' }, out: 'dist-orivon' })
    expect(readFileSync(join(root, '.gitignore'), 'utf8')).toBe(`node_modules\ndist-orivon/\n${STATE_IGNORE}`)
    expect(ran.out).toContain(words.initIgnored(['dist-orivon/', '.orivon/*', '!.orivon/visitor-page/']))
    const next = copyOf('next')
    await init(next)
    expect(configOf(next)).toMatchObject({ framework: 'next', out: 'dist' })
    expect(configOf(next).build).toBeUndefined()
  })

  it('adds the out folder and .orivon, but for the visitor page\'s pictures, to a .gitignore the project has, each once, and makes none the project lacks', async () => {
    const without = copyOf('vite')
    await init(without)
    expect(existsSync(join(without, '.gitignore'))).toBe(false)
    const plain = copyOf('vite')
    writeFileSync(join(plain, '.gitignore'), 'node_modules\ndist')
    const first = await init(plain)
    expect(readFileSync(join(plain, '.gitignore'), 'utf8')).toBe(`node_modules\ndist\n${STATE_IGNORE}`)
    expect(first.out).toContain(words.initIgnored(['.orivon/*', '!.orivon/visitor-page/']))
    const listed = copyOf('vite')
    writeFileSync(join(listed, '.gitignore'), 'dist\n/.orivon\n')
    const second = await init(listed)
    expect(readFileSync(join(listed, '.gitignore'), 'utf8')).toBe('dist\n/.orivon/*\n!/.orivon/visitor-page/\n')
    expect(second.out.some((line) => line.startsWith('added '))).toBe(false)
    expect(second.out).toContain(words.initVisitorIgnore(false))
  })

  it('changes no file of the project: it adds orivon.json, the visitor page\'s pictures and the lines of .gitignore, nothing else', async () => {
    for (const id of ['vite', 'next', 'sveltekit', 'angular']) {
      const root = copyOf(id)
      writeFileSync(join(root, '.gitignore'), 'node_modules\n')
      const before = snapshot(root)
      await init(root)
      const after = snapshot(root)
      expect(Object.keys(after).filter((path) => before[path] === undefined).sort(), id).toEqual([...INVITE_FILES, 'orivon.json'].sort())
      expect(Object.keys(before).filter((path) => before[path] !== after[path]), id).toEqual(['.gitignore'])
    }
  })

  it('takes the id, name and version of the manifest from package.json where they fit, and says nothing the rules refuse', async () => {
    const scoped = temporary()
    writeFileSync(join(scoped, 'package.json'), JSON.stringify({ name: '@Acme/shop', version: '3.4.5', devDependencies: { vite: '1' } }))
    await init(scoped)
    expect(composedOf(scoped)).toMatchObject({ id: 'acme.shop', name: '@Acme/shop', version: '3.4.5' })
    expect(rootFindings(composedOf(scoped))).toEqual([])
    const odd = temporary()
    writeFileSync(join(odd, 'package.json'), JSON.stringify({ version: 'latest', devDependencies: { vite: '1' } }))
    await init(odd)
    const manifest = composedOf(odd)
    expect(manifest['version']).toBe('0.1.0')
    expect(String(manifest['id'])).toMatch(/^orivon-sdk-test-[a-z0-9]+$/i)
    expect(manifest['name']).toMatch(/^orivon-sdk-test-/)
    expect(rootFindings(manifest)).toEqual([])
  })

  it('takes the name package.json gives as the id of a site, which the browser takes as it is, and a name the rules do not take only after the ones that are', () => {
    const idOf = (pkg: Record<string, unknown>, folder = 'my-folder'): unknown => (JSON.parse(manifestTextOf(pkg, folder, 'index.html')) as Record<string, unknown>)['id']
    expect(idOf({ name: 'my-site' })).toBe('my-site')
    expect(idOf({ name: 'com.acme.shop' })).toBe('com.acme.shop')
    expect(idOf({ name: '@acme/shop' })).toBe('acme.shop')
    expect(idOf({})).toBe('my-folder')
    expect(idOf({ name: 'x'.repeat(300) }, '---')).toBe('com.example.site')
    expect(idOf({ name: 'my site\u0000' }, 'Folder One')).toBe('my-site')
    expect(idOf({ name: '!!!' }, 'Folder One')).toBe('folder-one')
  })

  it('writes an id that pack takes to name its file, so a project is never initialised into one pack refuses', () => {
    for (const name of ['my-site', '@acme/shop', 'a~b', 'a.b']) {
      const id = String((JSON.parse(manifestTextOf({ name }, 'folder', 'index.html')) as Record<string, unknown>)['id'])
      expect(id, name).toMatch(/^[A-Za-z0-9._+-]+$/)
    }
  })

  it('is told a flag it has: a value for the build, the folder and the dev server override the row', async () => {
    const root = copyOf('vite')
    const ran = await init(root, ['--output', 'build', '--build', 'npm run build', '--dev', 'npm run dev', '--dev-url', 'http://127.0.0.1:3100'])
    expect(ran.code).toBe(0)
    expect(configOf(root)).toMatchObject({ build: { command: 'npm run build', output: 'build' }, start: { command: 'npm run dev', url: 'http://127.0.0.1:3100' }, port: 4780 })
  })
})

describe('init in a project, with plain HTML', () => {
  it('names the folder that holds the site, writes no build, and puts the manifest in the site beside what hash writes', async () => {
    const root = copyOf('plain')
    const ran = await init(root)
    expect(ran.code).toBe(0)
    expect(readFileSync(join(root, 'orivon.json'), 'utf8')).toBe(`${JSON.stringify({ framework: 'html', site: 'public', gate: invited('plain-site') }, null, 2)}\n`)
    expect(json(root, 'public/.well-known/orivon.json')).toMatchObject({ orivonApiVersion: 0, name: 'plain-site', entry: 'index.html' })
    expect(ran.out).toContain(words.initWroteSite(['orivon.json', 'public/.well-known/orivon.json']))
    expect(ran.out.slice(-4)).toEqual(words.initNextSite(false))
    expect(words.initNextSite(false)).toEqual(['Next:', '  orivon-sdk hash', '  orivon-sdk check', '  orivon-sdk dev'])
    expect(ran.out.some((line) => line.startsWith('build:') || line.startsWith('start:'))).toBe(false)
  })

  it('copies the seven files of the visitor page into the site folder, says how to add the two tags to a page and the text first in its body, and edits no page', async () => {
    const root = copyOf('plain')
    writeFileSync(join(root, 'public', 'index.html'), '<!doctype html>\n<title>a</title>\n')
    const before = snapshot(root)
    const ran = await init(root)
    expect(ran.code).toBe(0)
    for (const name of VISITOR_FILES) expect(readFileSync(join(root, 'public/orivon-gate', name)).equals(visitorBytes(name)), name).toBe(true)
    const after = snapshot(root)
    for (const page of ['public/index.html', 'public/style.css', 'package.json']) expect(after[page], page).toBe(before[page])
    const pictures = ['public/orivon-gate/site-icon.svg', 'public/orivon-gate/site-background.svg']
    expect(Object.keys(after).filter((path) => !(path in before)).sort()).toEqual(['orivon.json', 'public/.well-known/orivon.json', ...INVITE_FILES, ...pictures, ...VISITOR_FILES.map((name) => `public/orivon-gate/${name}`)].sort())
    const lines = words.initVisitorTags('public', visitorTags('', visitorSettingsOf({ mode: 'page', ...invited('a') }, false)))
    expect(lines[1]).toBe(`  <script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js" data-title="a" data-description="${invited('a')['description'] as string}" data-icon="site-icon.svg" data-background="site-background.svg"></script>`)
    expect(ran.out.slice(ran.out.indexOf(words.initVisitorCopied('public/orivon-gate')))).toEqual([words.initVisitorCopied('public/orivon-gate'), ...lines, ...words.initNextSite(false)])
  })

  it('is told by check, right after, which page has none of it', async () => {
    const root = copyOf('plain')
    await init(root)
    const checked: string[] = []
    await main(['check'], { cwd: root, env: NO_ENV, out: (line) => checked.push(line), err: () => undefined })
    expect(checked.filter((line) => line.includes('visitor page'))).toEqual([words.findingLine({ level: 'hint', file: 'index.html', what: words.pageNoVisitor(visitorTags('', visitorSettingsOf({ mode: 'page', ...invited('plain-site') }, false))) })])
  })

  it('writes nothing and says which folder when the site already holds an orivon-gate/ with other content, and takes one that holds the package\'s own files', async () => {
    const root = copyOf('plain')
    mkdirSync(join(root, 'public', 'orivon-gate'))
    writeFileSync(join(root, 'public', 'orivon-gate', 'core.js'), 'mine\n')
    const before = snapshot(root)
    const ran = await init(root)
    expect(ran.out).toEqual([words.findingLine({ level: 'problem', file: 'public/orivon-gate', what: words.initVisitorTaken })])
    expect(ran.code).toBe(1)
    expect(snapshot(root)).toEqual(before)
    writeFileSync(join(root, 'public', 'orivon-gate', 'core.js'), visitorBytes('core.js'))
    expect((await init(root)).code).toBe(0)
  })

  it('refuses an orivon-gate that is a file, since nothing can be copied into it', async () => {
    const root = copyOf('plain')
    writeFileSync(join(root, 'public', 'orivon-gate'), 'mine\n')
    const before = snapshot(root)
    expect((await init(root)).out).toEqual([words.findingLine({ level: 'problem', file: 'public/orivon-gate', what: words.initVisitorTaken })])
    expect(snapshot(root)).toEqual(before)
  })

  it('copies nothing for a framework with a build, whose pages `build` gives the visitor page', async () => {
    const root = copyOf('vite')
    expect((await init(root)).code).toBe(0)
    expect(existsSync(join(root, 'orivon-gate'))).toBe(false)
    expect(existsSync(join(root, 'public', 'orivon-gate'))).toBe(false)
  })

  it('takes pages at the root of the project as they are: orivon.json names html, and nothing else is written or changed but the visitor page\'s pictures', async () => {
    const root = copyOf('plain-at-root')
    const before = snapshot(root)
    const ran = await init(root)
    expect(ran.code).toBe(0)
    expect(configOf(root).framework).toBe('html')
    const pictures = Object.fromEntries(INVITE_FILES.map((path) => [path, readFileSync(join(root, path), 'utf8')]))
    expect(snapshot(root)).toEqual({ ...before, ...pictures, 'orivon.json': `${JSON.stringify({ framework: 'html', gate: invited('root-site') }, null, 2)}\n` })
    expect(ran.out.at(-4)).toBe('Next:')
  })

  it('does not overwrite a manifest the site already holds', async () => {
    const root = copyOf('plain')
    mkdirSync(join(root, 'public', '.well-known'))
    writeFileSync(join(root, 'public', '.well-known', 'orivon.json'), '{"mine":true}\n')
    const ran = await init(root)
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([words.findingLine({ level: 'problem', file: 'public/.well-known/orivon.json', what: words.initFileExists })])
    expect(existsSync(join(root, 'orivon.json'))).toBe(false)
    expect(readFileSync(join(root, 'public', '.well-known', 'orivon.json'), 'utf8')).toBe('{"mine":true}\n')
  })

  it('takes a project with build flags for a built one, since the flags say it has a build', async () => {
    const root = copyOf('plain')
    const ran = await init(root, ['--build', 'make site', '--output', 'web'])
    expect(ran.code).toBe(0)
    expect(configOf(root).build).toEqual({ command: 'make site', output: 'web' })
  })
})

describe('init in a project, with a framework it does not know', () => {
  it('needs the build command and the folder it writes as flags when nobody can be asked, and writes nothing without them', async () => {
    // A build script of the project's own, or a flag of these four, says it is built some way; with neither it gets a new project.
    const root = copyOf('nothing')
    const before = snapshot(root)
    const ran = await init(root, ['--dev', 'serve', '--dev-url', 'http://localhost:4000'])
    expect(ran).toMatchObject({ code: 2, out: [], err: [words.usageError(words.initNeedsAnswers(['--build', '--output']))] })
    expect((await init(root, ['--build', 'make'])).err).toEqual([words.usageError(words.initNeedsAnswers(['--output']))])
    expect(snapshot(root)).toEqual(before)
    const scripted = copyOf('lookalike-build-script')
    const kept = snapshot(scripted)
    expect((await init(scripted)).err).toEqual([words.usageError(words.initNeedsAnswers(['--output']))])
    expect((await init(scripted, [], { scripted: true })).err).toEqual([words.usageError(words.initNeedsAnswers(['--output']))])
    expect(snapshot(scripted)).toEqual(kept)
  })

  it('writes what the flags say, with no dev server unless it is given a command and an address', async () => {
    const root = copyOf('nothing')
    const ran = await init(root, ['--build', 'make site', '--output', 'web'])
    expect(ran.code).toBe(0)
    expect(ran.out[0]).toBe(words.initNoFramework)
    expect(configOf(root)).toEqual({ ...DEFAULT_SETTINGS, build: { command: 'make site', output: 'web' }, gate: invited('library') })
    expect(ran.out.some((line) => line.startsWith('For a static site') || line.startsWith('Addresses') || line.startsWith('Routing'))).toBe(false)
    const served = copyOf('nothing')
    await init(served, ['--build', 'make site', '--output', 'web', '--dev', 'make serve', '--dev-url', 'http://localhost:4000'])
    expect(configOf(served).start).toEqual({ command: 'make serve', url: 'http://localhost:4000' })
  })

  it('wants the dev command and its address together, and an address on this computer, with or without a port', async () => {
    const root = copyOf('nothing')
    expect((await init(root, ['--build', 'x', '--output', 'web', '--dev', 'serve'])).err).toEqual([words.usageError(words.initDevPair)])
    expect((await init(root, ['--build', 'x', '--output', 'web', '--dev-url', 'http://localhost:4000'])).err).toEqual([words.usageError(words.initDevPair)])
    const remote = await init(root, ['--build', 'x', '--output', 'web', '--dev', 'serve', '--dev-url', 'http://example.com:4000'])
    expect(remote.code).toBe(1)
    expect(remote.out).toEqual([words.findingLine({ level: 'problem', file: 'orivon.json', what: words.projectStartUrl('http://example.com:4000') })])
    expect(existsSync(join(root, 'orivon.json'))).toBe(false)
    const noPort = await init(root, ['--build', 'x', '--output', 'web', '--dev', 'serve', '--dev-url', 'http://localhost'])
    expect(noPort.code).toBe(0)
    expect(configOf(root)).toMatchObject({ start: { command: 'serve', url: 'http://localhost' }, port: 4780 })
  })

  it('serves on 4780, or on the next free port of 4782 and 4783 when the dev server is on one of them, never on the dev server\'s own and never on 4781', async () => {
    const wanted: [string, number][] = [['http://localhost:5173', 4780], ['http://localhost:4780', 4782], ['http://127.0.0.1:4782', 4780], ['http://localhost:4781', 4780]]
    for (const [url, port] of wanted) {
      const root = copyOf('nothing')
      const ran = await init(root, ['--build', 'x', '--output', 'web', '--dev', 'serve', '--dev-url', url])
      expect([url, ran.code]).toEqual([url, 0])
      expect([url, configOf(root).port]).toEqual([url, port])
      expect(ran.out).toContain(words.initDevServes(port))
    }
    expect(words.initDevServes(4782)).toBe('orivon-sdk start will serve the site for Orivon at http://127.0.0.1:4782')
  })

  it('says where orivon-sdk start serves right after the dev server\'s own line, and only when there is a dev server', async () => {
    const root = copyOf('astro')
    const ran = await init(root)
    expect(ran.out.indexOf(words.initDevServes(4780))).toBe(ran.out.indexOf(words.initDevLine('astro dev', 'http://localhost:4321')) + 1)
    for (const id of ['plain', 'vite']) expect((await init(copyOf(id))).out.some((line) => line.startsWith('orivon-sdk start will serve')), id).toBe(false)
  })

  it('refuses a folder the config refuses, naming the config key, and writes nothing', async () => {
    const root = copyOf('nothing')
    const ran = await init(root, ['--build', 'x', '--output', 'node_modules/site'])
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([words.findingLine({ level: 'problem', file: 'orivon.json', what: words.projectOutputNodeModules('node_modules/site') })])
    expect(existsSync(join(root, 'orivon.json'))).toBe(false)
  })

  it('asks the build command, the folder and the dev command, one question each, and the address only for a dev command', async () => {
    const root = copyOf('lookalike-build-script')
    const ran = await init(root, [], { answers: ['make site', 'web', ''] })
    expect(ran.code).toBe(0)
    expect(ran.questions).toEqual([
      words.initPrompt(words.initAskBuild, 'npm run build'),
      words.initPrompt(words.initAskOutput, ''),
      words.initPrompt(words.initAskDev, '')
    ])
    expect(configOf(root).build).toEqual({ command: 'make site', output: 'web' })
    expect(configOf(root).start).toBeUndefined()
    const served = copyOf('lookalike-build-script')
    const second = await init(served, [], { answers: ['make site', 'web', 'make serve', 'http://localhost:4000'] })
    expect(second.questions.at(-1)).toBe(words.initPrompt(words.initAskDevUrl, ''))
    expect(configOf(served).start).toEqual({ command: 'make serve', url: 'http://localhost:4000' })
  })

  it('asks only what a flag did not answer, and asks again for a build command or a folder left empty', async () => {
    const root = copyOf('nothing')
    const ran = await init(root, ['--build', 'make site'], { answers: ['', 'web', ''] })
    expect(ran.questions).toEqual([words.initPrompt(words.initAskOutput, ''), words.initPrompt(words.initAskOutput, ''), words.initPrompt(words.initAskDev, '')])
    expect(configOf(root).build).toEqual({ command: 'make site', output: 'web' })
  })

  it('offers the project\'s own build script as the answer, and takes it with --yes', async () => {
    const root = copyOf('lookalike-build-script')
    const asked = await init(root, [], { answers: ['', 'web', ''] })
    expect(asked.questions[0]).toBe(words.initPrompt(words.initAskBuild, 'npm run build'))
    expect(configOf(root).build).toEqual({ command: 'npm run build', output: 'web' })
    const yes = copyOf('lookalike-build-script')
    const taken = await init(yes, ['--yes', '--output', 'web'], { answers: [] })
    expect(taken.code).toBe(0)
    expect(taken.questions).toEqual([])
    expect(configOf(yes).build).toEqual({ command: 'npm run build', output: 'web' })
    const missing = copyOf('lookalike-build-script')
    expect((await init(missing, ['--yes'], { answers: [] })).err).toEqual([words.usageError(words.initNeedsAnswers(['--output']))])
  })

  it('ends with a finding when the person closes the input before the questions are answered', async () => {
    const root = copyOf('lookalike-build-script')
    const ran = await init(root, [], { answers: [] })
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([words.findingLine({ level: 'problem', file: 'build', what: words.initNoAnswer('build') })])
  })
})

describe('init in a folder where it cannot or should not go on', () => {
  it('refuses to overwrite orivon.json, and writes nothing when it is there', async () => {
    for (const taken of ['orivon.json']) {
      const root = copyOf('vite')
      writeFileSync(join(root, taken), '{"mine":true}\n')
      const before = snapshot(root)
      const ran = await init(root)
      expect([taken, ran.code]).toEqual([taken, 1])
      expect(ran.out).toEqual([words.findingLine({ level: 'problem', file: taken, what: words.initFileExists })])
      expect(snapshot(root)).toEqual(before)
    }
  })

  it('says the project file is there before it asks anything, so a second run is told so and not asked for answers', async () => {
    const root = copyOf('nothing')
    writeFileSync(join(root, 'orivon.json'), '{}\n')
    const ran = await init(root, [], { answers: [] })
    expect(ran).toMatchObject({ code: 1, out: [words.findingLine({ level: 'problem', file: 'orivon.json', what: words.initFileExists })], questions: [] })
  })

  it('says what it needs to write a new project when the folder holds nothing, and stops when the package.json cannot be read', async () => {
    const empty = temporary()
    expect(await init(empty)).toMatchObject({ code: 2, out: [], err: [words.usageError(words.initScaffoldNeedsChoice)] })
    const broken = temporary()
    writeFileSync(join(broken, 'package.json'), '{ "name": ')
    const ran = await init(broken)
    expect(ran.code).toBe(1)
    expect(ran.out).toHaveLength(1)
    expect(ran.out[0]).toContain('package.json')
    const array = temporary()
    writeFileSync(join(array, 'package.json'), '[]')
    expect((await init(array)).code).toBe(1)
  })

  it('names a flag it has no question for, and leaves the flags of a template to the template', async () => {
    const root = copyOf('vite')
    expect((await init(root, ['--nope', 'x'])).err).toEqual([words.usageError(words.initSiteFlagUnknown('nope'))])
    const folder = temporary()
    const withTemplate = await init(folder, ['site', '--template', 'name-resolution', '--build', 'x'])
    expect(withTemplate.code).toBe(2)
    expect(withTemplate.err[0]).toContain('--build')
    expect(existsSync(join(folder, 'site'))).toBe(false)
  })

  it('keeps what a folder name and a template said before: a folder without a template, or a template without a folder', async () => {
    const root = temporary()
    expect((await init(root, ['x'])).err).toEqual([words.usageError(words.initNeedsTemplate(listTemplates()))])
    expect((await init(root, ['--template', 'name-resolution'])).err).toEqual([words.usageError(words.missingArgument('init', 'dir'))])
    expect((await init(root, ['--template', 'nope'])).err).toEqual([words.usageError(words.missingArgument('init', 'dir'))])
  })
})
