// detect() over projects that import packages: the crawl goes from the project's own code into `node_modules`, takes the
// file of each package a browser build takes, and reads a package's uses by the rules for packages: `fs` where it is
// called, an address that is not written once per package. Each project is one of `detect-packages-fixtures.ts`.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { pluginFor } from '../src/adapters/vite-plugin.ts'
import { builtinRule } from '../src/detect/builtins.ts'
import { crawl } from '../src/detect/crawl.ts'
import { entriesOf } from '../src/detect/entries.ts'
import { detect } from '../src/detect/index.ts'
import { projectResolver } from '../src/detect/resolve.ts'
import type { Detection, Use } from '../src/detect/types.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { smallShim } from './adapter-support.ts'
import { BROWSER_FIELD, BUILT_ADDRESS, COMMONJS, EXPORTS_CONDITIONS, PATHS_AND_PACKAGES } from './detect-packages-fixtures.ts'

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** A new folder holding `files`, removed after the test. */
function folderOf (files: Readonly<Record<string, string>>): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orivon-detect-packages-')))
  folders.push(dir)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  return dir
}

function projectOf (files: Readonly<Record<string, string>>): Project {
  const loaded = loadProject(folderOf(files))
  if (loaded.project === undefined) throw new Error(loaded.findings.map((finding) => finding.what).join('; '))
  return loaded.project
}

const rowsOf = (found: Detection): string[] => found.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)
const whereOf = (uses: readonly Use[]): string[] => uses.map((use) => `${use.module}${use.member === null ? '' : `.${use.member}`} ${use.file}:${String(use.line)}`)

describe('a package\'s browser field', () => {
  it('swaps the files and the built-ins it names, and names the entry a browser build takes', async () => {
    const found = await detect(projectOf(BROWSER_FIELD))
    expect(rowsOf(found)).toEqual([
      'net.https.connect api.browser.example:443 node_modules/mapped/browser.js:4',
      'net.https.connect relay.browser.example:443 node_modules/mapped/lib/net-shim.js:1',
      'media.camera node_modules/swapped/web.js:1'
    ])
    expect(found.warnings).toEqual([])
    expect(whereOf(found.uses)).toEqual([
      'web.fetch node_modules/mapped/browser.js:4',
      'web.fetch node_modules/mapped/lib/net-shim.js:1',
      'web.navigator.mediaDevices.getUserMedia node_modules/swapped/web.js:1'
    ])
  })

  it('gives each use of a package the package\'s name, its file and the role of the code that imports it, and never own', async () => {
    const found = await detect(projectOf(BROWSER_FIELD))
    expect(found.uses.map(({ own, package: name, role }) => `${String(own)} ${String(name)} ${role}`)).toEqual(['false mapped page', 'false mapped page', 'false swapped page'])
  })
})

describe('a package\'s exports', () => {
  it('take the conditions a browser build takes, a subpath of its own, and nothing from a folder the map closes or from main', async () => {
    const found = await detect(projectOf(EXPORTS_CONDITIONS))
    expect(rowsOf(found)).toEqual([
      'net.https.connect api.conditional.example:443 node_modules/conditional/browser.mjs:1',
      'net.udp.bind.network 6881 node_modules/conditional/helper-browser.mjs:2'
    ])
    expect(new Set(found.uses.map((use) => use.file))).toEqual(new Set(['node_modules/conditional/browser.mjs', 'node_modules/conditional/helper-browser.mjs']))
  })
})

describe('a CommonJS package', () => {
  it('is followed through require, a main and a sibling with no extension, and not into JSON or a name the code does not write', async () => {
    const found = await detect(projectOf(COMMONJS))
    expect(rowsOf(found)).toEqual(['net.https.connect irc.libera.chat:6697 node_modules/cjs-client/lib/index.js:5'])
    expect(whereOf(found.uses.filter((use) => use.member === null))).toEqual([
      'tls node_modules/cjs-client/lib/index.js:2',
      'os node_modules/cjs-client/lib/util.js:1',
      'cluster node_modules/cjs-client/lib/util.js:2'
    ])
  })

  it('names a built-in the shim has no module for at the file and line of the package that loads it', async () => {
    const found = await detect(projectOf(COMMONJS))
    expect(found.uses.find((use) => use.module === 'cluster' && use.member === null)).toMatchObject({ file: 'node_modules/cjs-client/lib/util.js', line: 2, column: 17, own: false, package: 'cjs-client' })
  })
})

describe('an address a package builds from parts', () => {
  it('is one warning for each package and permission, at its first call, however many calls build one', async () => {
    const found = await detect(projectOf(BUILT_ADDRESS))
    expect(found.rows).toEqual([])
    expect(found.warnings).toEqual([
      { kind: 'built-address', text: words.warnBuiltAddress('net.https.connect'), file: 'node_modules/api-client/index.js', line: 4 },
      { kind: 'built-address', text: words.warnBuiltAddress('net.tcp.connect'), file: 'node_modules/api-client/index.js', line: 7 },
      { kind: 'built-address', text: words.warnBuiltAddress('net.https.connect'), file: 'node_modules/pinger/ping.js', line: 2 }
    ])
  })

  it('in the project\'s own code is still a warning for each line', async () => {
    const own = "import net from 'node:net'\nconst host = ['irc', 'example'].join('.')\nnet.connect(6667, host)\nnet.connect(6697, host)\n"
    const found = await detect(projectOf({ ...BUILT_ADDRESS, 'src/main.js': own }))
    expect(found.warnings.map((warning) => `${warning.kind} ${warning.file}:${String(warning.line)}`)).toEqual(['built-address src/main.js:3', 'built-address src/main.js:4'])
  })
})

describe('a tsconfig paths alias', () => {
  it('leads to the project\'s own file before a package of the same name, and own code leads on into a package that prefers module', async () => {
    const found = await detect(projectOf(PATHS_AND_PACKAGES))
    expect(rowsOf(found)).toEqual(['net.tcp.connect irc.libera.chat:6667 src/vendor/net-helper.ts:2'])
    expect(found.warnings).toEqual([{ kind: 'built-address', text: words.warnBuiltAddress('net.tcp.listen.network'), file: 'node_modules/listener/esm/index.js', line: 2 }])
    expect(new Set(found.uses.map((use) => `${use.file} ${String(use.own)}`))).toEqual(new Set(['src/vendor/net-helper.ts true', 'node_modules/listener/esm/index.js false']))
  })
})

describe('fs in a package', () => {
  const files = {
    'node_modules/loader/package.json': '{ "name": "loader", "main": "index.js" }\n',
    'node_modules/loader/index.js': "module.exports = require('fs')\n",
    'node_modules/caller/package.json': '{ "name": "caller", "main": "index.js" }\n',
    'node_modules/caller/index.js': "const fs = require('fs')\n\nmodule.exports = () => fs.readFileSync('a')\n"
  }

  it('is found where the package calls it, not where it loads it', async () => {
    const found = await detect(projectOf({ ...BUILT_ADDRESS, ...files, 'src/main.js': "import 'loader'\nimport 'caller'\n" }))
    expect(rowsOf(found)).toEqual(['fs node_modules/caller/index.js:3'])
  })

  it('needs no row of its own where the project\'s own code loads fs: the row names the project\'s line', async () => {
    const found = await detect(projectOf({ ...BUILT_ADDRESS, ...files, 'src/main.js': "import 'caller'\nimport fs from 'node:fs'\n" }))
    expect(rowsOf(found)).toEqual(['fs src/main.js:2'])
  })
})

describe('a bare name of a built-in', () => {
  const files = {
    ...BUILT_ADDRESS,
    'src/main.js': "import { EventEmitter } from 'events'\nimport punycode from 'punycode'\nimport cluster from 'cluster'\nnew EventEmitter(punycode, cluster)\n",
    'node_modules/events/package.json': '{ "name": "events", "main": "events.js" }\n',
    'node_modules/events/events.js': "require('fs').readFileSync('never')\n",
    'node_modules/punycode/package.json': '{ "name": "punycode", "main": "punycode.js" }\n',
    'node_modules/punycode/punycode.js': "module.exports = () => fetch('https://puny.example/')\n"
  }

  it('is the built-in where the shim has a module for it, else a package of that name where one is installed, as the Vite plugin decides', () => {
    const shim = smallShim()
    const project = projectOf(files)
    const found = crawl(entriesOf(project).entries, { dir: project.dir, resolver: projectResolver(project.dir), builtins: builtinRule(shim) })
    expect(whereOf(found.uses)).toEqual([
      'web.fetch node_modules/punycode/punycode.js:1',
      'events src/main.js:1',
      'cluster src/main.js:3',
      'events.EventEmitter src/main.js:4'
    ])
    const plugin = pluginFor({ shim })
    const main = join(project.dir, 'src/main.js')
    expect(plugin.resolveId.call(undefined, 'events', main, {})).toBe(join(shim, 'dist/node/events.js'))
    expect(plugin.resolveId.call(undefined, 'punycode', main, {})).toBeNull()
    expect(() => plugin.resolveId.call(undefined, 'cluster', main, {})).toThrow(words.adaptersUnmapped('cluster'))
  })

  it('is the built-in whatever is installed, when no built shim says which names it has a module for', () => {
    const project = projectOf(files)
    const found = crawl(entriesOf(project).entries, { dir: project.dir, resolver: projectResolver(project.dir), builtins: builtinRule(folderOf({ 'package.json': '{ "name": "@orivon/shim" }\n' })) })
    expect(whereOf(found.uses)).toEqual(['events src/main.js:1', 'punycode src/main.js:2', 'cluster src/main.js:3', 'events.EventEmitter src/main.js:4'])
  })
})

describe('a package file', () => {
  it('that loads no built-in and names none of the page\'s functions is not parsed, and the crawl still follows what it imports', () => {
    const project = projectOf({
      ...BUILT_ADDRESS,
      'src/main.js': "import 'plain'\n",
      'node_modules/plain/package.json': '{ "name": "plain", "main": "index.js" }\n',
      'node_modules/plain/index.js': "const next = require('./next.js')\nimport('./later.js')\nmodule.exports = next\n",
      'node_modules/plain/next.js': 'module.exports = 1\n',
      'node_modules/plain/later.js': "export const ask = () => fetch('https://later.example/')\n"
    })
    const found = crawl(entriesOf(project).entries, { dir: project.dir, resolver: projectResolver(project.dir) })
    expect(found.files).toEqual(['node_modules/plain/index.js', 'node_modules/plain/later.js', 'node_modules/plain/next.js', 'src/main.js'])
    expect(found.parsed).toEqual(['node_modules/plain/later.js', 'src/main.js'])
    expect(whereOf(found.uses)).toEqual(['web.fetch node_modules/plain/later.js:1'])
  })
})

describe('the Web3sites page\'s package that calls an Electron function', () => {
  it('gives the support report the call at the file and line of the package', async () => {
    const found = await detect(projectOf({
      ...BUILT_ADDRESS,
      'src/main.js': "import 'pkg'\n",
      'node_modules/pkg/package.json': '{ "name": "pkg", "version": "1.0.0", "main": "index.js" }\n',
      'node_modules/pkg/index.js': "const { globalShortcut } = require('electron')\nglobalShortcut.register('X', () => undefined)\n"
    }))
    expect(whereOf(found.uses)).toEqual(['electron node_modules/pkg/index.js:1', 'electron.globalShortcut.register node_modules/pkg/index.js:2'])
    expect(found.uses.every((use) => !use.own && use.package === 'pkg')).toBe(true)
  })
})
