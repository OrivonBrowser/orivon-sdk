// The identity script of a page that imports `electron` in a project with no main process: the tag a build writes for it, where
// in a page it stands, which pages and which projects get it, and, with a shim that has the script, the site `build` writes.
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it, vi } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'
import type { Detection, Use } from '../src/detect/types.ts'
import { IDENTITY_ATTRIBUTES, identifyPage, placeIdentity } from '../src/electron/identity-script.ts'
import { warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { run } from './bundle-support.ts'
import { SHIM_BOOTS, bootConfig, bootShim, filesIn, named, toyProject, unhashed } from './electron-support.ts'
import { SHIM, folder, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const SCRIPT = 'orivon-electron/identity.0a1b2c3d.js'
const tag = (address: string, electron = '44.9.3'): string => `<script src="${address}" data-orivon-electron="${electron}" data-orivon-chrome=""></script>`
const IDENTITY = 'globalThis.__orivonElectronIdentity = () => undefined\n'

/** A stand-in for the shim's package that has the identity script beside the boot. */
function identityShim (): string {
  const shim = bootShim()
  const manifest = JSON.parse(readFileSync(join(shim, 'package.json'), 'utf8')) as { exports: Record<string, string> }
  manifest.exports['./electron/identity'] = './dist/electron/identity.js'
  return writeFiles(shim, { 'package.json': JSON.stringify(manifest), 'dist/electron/identity.js': IDENTITY })
}

const use = (given: Partial<Use>): Use => ({ module: 'electron', member: 'ipcRenderer.send', args: [], file: 'renderer.js', line: 1, column: 1, own: true, package: null, role: 'page', ...given })
const detected = (...uses: Use[]): Detection => ({ uses, rows: [], capabilities: {}, warnings: [] })

const SITE = {
  'package.json': '{ "name": "notes", "version": "1.0.0" }\n',
  'orivon.json': '{ "name": "Notes" }\n'
}
const PAGE = '<!doctype html>\n<html>\n<head>\n  <title>Notes</title>\n  <script src="renderer.js"></script>\n</head>\n<body></body>\n</html>\n'

describe('the tag of the identity script', () => {
  it('names its two versions with the attributes the shim reads them from', (context) => {
    const contract = join(SHIM, 'src/shim-electron/boot-contract.ts')
    const text = existsSync(contract) ? readFileSync(contract, 'utf8') : ''
    if (!text.includes('interface IdentityScriptAttributes')) context.skip(`the shim at ${SHIM} declares no IdentityScriptAttributes in src/shim-electron/boot-contract.ts: set ORIVON_SHIM_ROOT to a shim that has the identity script`)
    const names: string[] = []
    ts.createSourceFile(contract, text, ts.ScriptTarget.Latest, true).forEachChild((node) => {
      if (ts.isInterfaceDeclaration(node) && node.name.text === 'IdentityScriptAttributes') names.push(...node.members.map((member) => (member.name !== undefined && ts.isStringLiteral(member.name) ? member.name.text : '')))
    })
    expect(Object.values(IDENTITY_ATTRIBUTES)).toEqual(names)
    expect(IDENTITY_ATTRIBUTES).toEqual({ electron: 'data-orivon-electron', chrome: 'data-orivon-chrome' })
  })
})

describe('a page given the identity script', () => {
  it('has it as its first script: a classic script by its address, with the Electron version and an empty Chromium on its tag', () => {
    expect(identifyPage(PAGE, 'index.html', SCRIPT, '44.9.3')).toBe(PAGE.replace('  <script src="renderer.js">', `  ${tag(SCRIPT)}\n  <script src="renderer.js">`))
  })

  it('names the script from where the page is, and from the root where the page names its own scripts so', () => {
    expect(identifyPage(PAGE, 'docs/guide/index.html', SCRIPT, '44.9.3')).toContain(tag(`../../${SCRIPT}`))
    expect(identifyPage(PAGE.replace('src="renderer.js"', 'src="/renderer.js"'), 'docs/index.html', SCRIPT, '44.9.3')).toContain(tag(`/${SCRIPT}`))
  })

  it('has it at the end of the head when its scripts are in the body, and ahead of a style sheet that stands before its first script', () => {
    const body = '<!doctype html>\n<html>\n<head>\n<title>Notes</title>\n</head>\n<body>\n<script src="renderer.js"></script>\n</body>\n</html>\n'
    expect(identifyPage(body, 'index.html', SCRIPT, '30.1.2')).toBe(body.replace('</head>', `${tag(SCRIPT, '30.1.2')}\n</head>`))
    const styled = PAGE.replace('  <script src="renderer.js">', '  <link rel="stylesheet" href="style.css">\n  <script src="renderer.js">')
    expect(identifyPage(styled, 'index.html', SCRIPT, '44.9.3')).toContain(`  ${tag(SCRIPT)}\n  <link rel="stylesheet" href="style.css">\n  <script src="renderer.js">`)
  })

  it('is left as it is when it runs no script, when it has the script or the boot already, and when its <base> leads outside the site', () => {
    const plain = '<!doctype html>\n<title>About</title>\n<script type="application/json">{}</script>\n<p>About</p>\n'
    expect(identifyPage(plain, 'about.html', SCRIPT, '44.9.3')).toBe(plain)
    const once = identifyPage(PAGE, 'index.html', SCRIPT, '44.9.3')
    expect(identifyPage(once, 'index.html', 'orivon-electron/identity.99999999.js', '45.0.0')).toBe(once)
    const booted = PAGE.replace('  <script src="renderer.js">', '  <script src="orivon-electron/boot.0a1b2c3d.js"></script>\n  <script type="orivon/held" data-orivon-type="classic" src="renderer.js">')
    expect(identifyPage(booted, 'index.html', SCRIPT, '44.9.3')).toBe(booted)
    const based = PAGE.replace('<title>', '<base href="https://elsewhere.example/">\n  <title>')
    expect(identifyPage(based, 'index.html', SCRIPT, '44.9.3')).toBe(based)
  })

  it('keeps the script ahead of the page\'s own once the page is fitted: the visitor page first, then the identity, then a script the page wrote in itself', () => {
    const written = PAGE.replace('  <script src="renderer.js">', '  <script>window.early = process.versions.electron</script>\n  <script src="renderer.js">')
    const fitted = fitPage(identifyPage(written, 'index.html', SCRIPT, '44.9.3'), 'index.html', visitorOptions({ mode: 'page' })).text
    const scripts = [...fitted.matchAll(/<script\b[^>]*>/g)].map((found) => found[0])
    expect(scripts.map((script) => /src="([^"]*)"/.exec(script)?.[1]?.replace(/\.[0-9a-f]{12}\.js$/, '.<hash>.js'))).toEqual(['orivon-gate/core.js', 'orivon-gate/gate.js', SCRIPT, './index.inline.<hash>.js', 'renderer.js'])
    expect(fitted).toContain(tag(SCRIPT))
  })
})

describe('the pages of a folder given the identity script', () => {
  const pages = (): string => writeFiles(folder(), { 'index.html': PAGE, 'docs/guide.html': PAGE, 'about.html': '<!doctype html>\n<title>About</title>\n', 'renderer.js': 'require("electron")\n' })

  it('each get it when the project has no main process and a file of its own imports electron: the shim\'s script copied under the hash of its bytes, and the version the shim follows', () => {
    const dir = pages()
    expect(placeIdentity({ project: projectOf(SITE), detected: detected(use({})), dir, shim: identityShim() })).toEqual([])
    const script = named(dir, 'orivon-electron/identity.<hash>.js')
    expect(readFileSync(join(dir, script), 'utf8')).toBe(IDENTITY)
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe(identifyPage(PAGE, 'index.html', script, '44.9.3'))
    expect(readFileSync(join(dir, 'docs/guide.html'), 'utf8')).toContain(tag(`../${script}`))
    expect(readFileSync(join(dir, 'about.html'), 'utf8')).toBe('<!doctype html>\n<title>About</title>\n')
  })

  it('carry the version of the electron package the project installs', () => {
    const dir = pages()
    const project = projectOf({ ...SITE, 'node_modules/electron/package.json': '{ "name": "electron", "version": "30.1.2" }\n' })
    placeIdentity({ project, detected: detected(use({})), dir, shim: identityShim() })
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toContain(tag(named(dir, 'orivon-electron/identity.<hash>.js'), '30.1.2'))
  })

  it('are left as they are when only a package imports electron, when the project turns the identity off, and for an app with a main process, whose pages have the boot', () => {
    for (const [project, found] of [
      [projectOf(SITE), detected(use({ own: false, package: 'debug', file: 'node_modules/debug/src/index.js' }), use({ module: 'fs' }))],
      [projectOf({ ...SITE, 'orivon.json': '{ "name": "Notes", "identifyAsElectron": false }\n' }), detected(use({}))],
      [toyProject(), detected(use({ role: 'preload', file: 'preload.js' }))]
    ] as const) {
      const dir = pages()
      const before = filesIn(dir)
      expect(placeIdentity({ project, detected: found, dir, shim: identityShim() })).toEqual([])
      expect(filesIn(dir)).toEqual(before)
      expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe(PAGE)
    }
  })

  it('are left as they are, with a warning at the first import, when the shim has no identity script', () => {
    const dir = pages()
    const shim = bootShim()
    expect(placeIdentity({ project: projectOf(SITE), detected: detected(use({ file: 'src/b.js', line: 7 }), use({ file: 'src/a.js', line: 3 })), dir, shim })).toEqual([warning('src/b.js:7', words.electronShimNoIdentity(shim))])
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe(PAGE)
    expect(existsSync(join(dir, 'orivon-electron'))).toBe(false)
  })
})

/** Whether the shim the specs build with exports the identity script. */
function shimIdentifies (): boolean {
  try {
    createRequire(join(SHIM, 'package.json')).resolve('@orivon/shim/electron/identity')
    return true
  } catch {
    return false
  }
}

describe('orivon-sdk build, with a shim that has the identity script', () => {
  const env = { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }
  const NOTES = {
    ...SITE,
    'orivon.json': '{ "name": "Notes", "framework": "html" }\n',
    'index.html': PAGE,
    'renderer.js': 'const { ipcRenderer } = require(\'electron\')\nwindow.send = (name) => ipcRenderer.send(name)\n'
  }
  const needsIdentity = (context: { skip: (note?: string) => never }): void => {
    if (!shimIdentifies()) context.skip(`the shim at ${SHIM} has no electron/identity: set ORIVON_SHIM_ROOT to a shim that has it`)
  }

  it('places the script in a page that imports electron in a site with no main process: after the visitor page and ahead of the page\'s own script, and no boot', async (context) => {
    needsIdentity(context)
    const project = projectOf(NOTES)
    const built = await run(project.dir, env, 'build')
    expect(built.err).toEqual([])
    expect(built.code).toBe(0)
    const out = join(project.dir, 'dist')
    const script = named(out, 'orivon-electron/identity.<hash>.js')
    expect(readFileSync(join(out, script))).toEqual(readFileSync(join(SHIM, 'dist/electron/identity.js')))
    const page = readFileSync(join(out, 'index.html'), 'utf8')
    const at = (text: string): number => page.indexOf(text)
    expect(page).toMatch(new RegExp(`<script src="${script.replaceAll('.', '\\.')}" data-orivon-electron="\\d+\\.\\d+\\.\\d+[^"]*" data-orivon-chrome=""></script>`))
    expect(at('orivon-gate/gate.js')).toBeGreaterThan(-1)
    expect(at('orivon-gate/gate.js')).toBeLessThan(at(script))
    expect(at(script)).toBeLessThan(at('<script src="renderer.'))
    expect(filesIn(out).filter((file) => file.startsWith('orivon-electron/')).map(unhashed)).toEqual(['orivon-electron/identity.<hash>.js'])
    expect(readFileSync(join(project.dir, 'index.html'), 'utf8'), 'the page of the project is as its author wrote it').toBe(PAGE)

    const second = await run(project.dir, env, 'build')
    expect(second.code).toBe(0)
    expect(readFileSync(join(out, 'index.html'), 'utf8'), 'a second build writes the same page').toBe(page)
  })

  it('places none where the project turns the identity off', async (context) => {
    needsIdentity(context)
    const project = projectOf({ ...NOTES, 'orivon.json': '{ "name": "Notes", "framework": "html", "identifyAsElectron": false }\n' })
    expect((await run(project.dir, env, 'build')).code).toBe(0)
    expect(filesIn(join(project.dir, 'dist')).filter((file) => file.startsWith('orivon-electron/'))).toEqual([])
    expect(readFileSync(join(project.dir, 'dist/index.html'), 'utf8')).not.toContain('data-orivon-electron')
  })

  it('places none in an app with a main process: its page has the boot, which is told the identity in its config, on or off', async (context) => {
    needsIdentity(context)
    if (!SHIM_BOOTS) context.skip(`the shim at ${SHIM} has no electron/boot and electron/runtime`)
    for (const identify of [true, false]) {
      const project = toyProject({ 'orivon.json': JSON.stringify({ name: 'Toy notes', identifyAsElectron: identify, electron: { main: 'main.js', preload: 'preload.js', page: 'index.html' } }) })
      expect((await run(project.dir, env, 'build')).code).toBe(0)
      const out = join(project.dir, 'dist-orivon')
      expect(filesIn(out).filter((file) => file.startsWith('orivon-electron/identity.'))).toEqual([])
      expect(readFileSync(join(out, 'index.html'), 'utf8')).not.toContain('data-orivon-electron')
      expect(readFileSync(join(out, 'index.html'), 'utf8')).toContain(`<script src="${named(out, 'orivon-electron/boot.<hash>.js')}"></script>`)
      expect(bootConfig(out).identity).toMatchObject({ chrome: '', identify })
    }
  })
})
