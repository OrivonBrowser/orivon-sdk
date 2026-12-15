// The SDK keys of `orivon.json`, one by one: what each takes, what it is refused for, and what is taken when it is left out.
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, gateOf, parseProjectText } from '../src/project.ts'
import type { ProjectSettings } from '../src/project.ts'
import { DEFAULTS, frameworkNames, nearestOf } from '../src/project-settings.ts'
import * as words from '../src/words.ts'

const only = (project: Record<string, unknown>): string[] => parseProjectText(JSON.stringify(project)).findings.map((finding) => finding.what)
const read = (project: Record<string, unknown>): ProjectSettings | undefined => parseProjectText(JSON.stringify(project)).settings
const BUILD = { command: 'vite build', output: 'build' }
const START = { command: 'vite', url: 'http://localhost:5173' }
const ELECTRON = { main: 'src/main/index.js', preload: 'src/preload/main.js', page: 'dist/index.html', build: 'pnpm run pack' }

describe('every key left out', () => {
  it('is its default: port 4780, out dist, the visitor page on, detection on, and the page read as Electron', () => {
    expect(read({})).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS).toEqual({ detectPermissions: true, identifyAsElectron: true, keepSourceMaps: false, port: 4780, out: 'dist', gate: 'page' })
  })

  it('takes out dist-orivon for an Electron app, beside the desktop build in dist', () => {
    expect(read({ electron: ELECTRON })?.out).toBe('dist-orivon')
    expect(read({ electron: ELECTRON, out: 'web' })?.out).toBe('web')
    expect(DEFAULTS.electronOut).toBe('dist-orivon')
  })
})

describe('the build key', () => {
  it('holds the command and the folder it writes, and is kept as written', () => {
    expect(read({ build: BUILD })).toEqual({ ...DEFAULT_SETTINGS, build: BUILD })
    expect(read({ build: { command: 'next build', output: 'web/out-next' }, out: 'pack' })?.build).toEqual({ command: 'next build', output: 'web/out-next' })
  })

  it('is an object that names both fields and no other', () => {
    expect(only({ build: 'vite build' })).toEqual([words.projectObject('build', 'vite build')])
    expect(only({ build: {} })).toEqual([words.required('build.command'), words.required('build.output')])
    expect(only({ build: { command: 'x', output: 'dist', watch: true } })).toEqual([words.projectExtraKey('build', 'watch')])
    expect(only({ build: { command: '', output: 'dist' } })).toEqual([words.projectText('build.command', '')])
    expect(only({ build: { command: 4, output: 'dist' } })).toEqual([words.projectText('build.command', 4)])
  })

  it('writes its output to a folder inside the project, never .orivon', () => {
    expect(only({ build: { command: 'x', output: '/dist' } })).toEqual([words.projectFolder('build.output', '/dist', 'not an absolute path')])
    expect(only({ build: { command: 'x', output: '../dist' } })).toEqual([words.projectFolder('build.output', '../dist', 'with no ".." or empty part')])
    expect(only({ build: { command: 'x', output: '' } })).toEqual([words.projectFolder('build.output', '', 'not empty text')])
    expect(only({ build: { command: 'x', output: 7 } })).toEqual([words.projectFolder('build.output', 7, 'not empty text')])
    expect(only({ build: { command: 'x', output: '.orivon/raw' } })).toEqual([words.projectStateFolder('build.output', '.orivon/raw')])
  })

  it('may write to the out folder itself, as Vite writes dist, but never inside it, and never to node_modules', () => {
    expect(only({ build: { command: 'x', output: 'dist' } })).toEqual([])
    expect(only({ build: { command: 'x', output: 'DIST' } })).toEqual([])
    expect(only({ build: { command: 'x', output: 'dist/web' } })).toEqual([words.projectOutputInOut('dist/web', 'dist')])
    expect(only({ build: { command: 'x', output: 'pack/web' }, out: 'pack' })).toEqual([words.projectOutputInOut('pack/web', 'pack')])
    expect(only({ build: { command: 'x', output: 'node_modules' } })).toEqual([words.projectOutputNodeModules('node_modules')])
    expect(only({ build: { command: 'x', output: 'web/node_modules/.cache' } })).toEqual([words.projectOutputNodeModules('web/node_modules/.cache')])
  })

  it('never has out inside the folder the build writes, whatever the case', () => {
    expect(only({ build: { command: 'x', output: 'build' }, out: 'build/pack' })).toEqual([words.projectOutInOutput('build/pack', 'build')])
    expect(only({ build: { command: 'x', output: 'Build' }, out: 'build/pack/deep' })).toEqual([words.projectOutInOutput('build/pack/deep', 'Build')])
    expect(words.projectOutInOutput('dist/pack', 'dist')).toBe('out "dist/pack" is inside build.output "dist": the built site would be written into the folder it is built from, so set out to a folder beside the output')
  })

  it('takes a folder beside out, or one that only starts with the same letters', () => {
    expect(only({ build: { command: 'x', output: 'output' } })).toEqual([])
    expect(only({ build: { command: 'x', output: 'dist' }, out: 'dist-pack' })).toEqual([])
    expect(only({ build: { command: 'x', output: '.output/public' } })).toEqual([])
  })

  it('is not compared with out when out is itself refused, and out is never .orivon', () => {
    expect(only({ build: BUILD, out: '../out' })).toEqual([words.projectFolder('out', '../out', 'with no ".." or empty part')])
    expect(only({ out: '.orivon' })).toEqual([words.projectStateFolder('out', '.orivon')])
  })
})

describe('site beside build', () => {
  it('is a problem in one sentence that says which of the two to keep, with out as the project names it', () => {
    expect(only({ build: BUILD, site: 'web' })).toEqual([words.projectSiteWithBuild('dist')])
    expect(only({ build: BUILD, site: 'site', out: 'pack' })).toEqual([words.projectSiteWithBuild('pack')])
    expect(words.projectSiteWithBuild('pack')).toBe('site and build are both set, and each says where the site folder is (with build it is pack): remove site to keep build, or remove build to keep site')
  })

  it('is said when build is wrong too, and not when only one of the two is there', () => {
    expect(only({ build: 3, site: 'web' })).toEqual([words.projectObject('build', 3), words.projectSiteWithBuild('dist')])
    expect(only({ site: 'web' })).toEqual([])
    expect(only({ site: '/etc' })).toEqual([words.projectFolder('site', '/etc', 'not an absolute path')])
  })
})

describe('the start key and the port', () => {
  it('holds the command and the address the dev server answers at, and is kept as written', () => {
    expect(read({ start: START })?.start).toEqual(START)
    expect(read({ start: { command: 'next dev', url: 'http://127.0.0.1:3000/app' }, port: 4790 })).toMatchObject({ start: { command: 'next dev', url: 'http://127.0.0.1:3000/app' }, port: 4790 })
    expect(read({ start: { command: 'x', url: 'http://[::1]:8080' } })?.start?.url).toBe('http://[::1]:8080')
  })

  it('is an object that names its two fields and no other', () => {
    expect(only({ start: [] })).toEqual([words.projectObject('start', [])])
    expect(only({ start: {} })).toEqual([words.required('start.command'), words.required('start.url')])
    expect(only({ start: { ...START, host: 'x' } })).toEqual([words.projectExtraKey('start', 'host')])
    expect(only({ start: { ...START, port: 4780 } })).toEqual([words.projectExtraKey('start', 'port')])
  })

  it.each([
    ['an https address', 'https://localhost:5173'],
    ['a host on the internet', 'http://example.com:5173'],
    ['a host that only starts with localhost', 'http://localhost.example.com:5173'],
    ['an address that is every interface', 'http://0.0.0.0:5173'],
    ['an address with a password', 'http://user:secret@localhost:5173'],
    ['a host and port with no scheme', 'localhost:5173'],
    ['text with no address in it', 'not an address'],
    ['a number', 5173]
  ])('refuses %s as the address', (_name, url) => {
    expect(only({ start: { ...START, url } })).toEqual([words.projectStartUrl(url)])
  })

  it.each([1024, 4780, 65535])('takes port %s', (port) => {
    expect(only({ port })).toEqual([])
  })

  it.each([0, 80, 1023, 65536, 5173.5, -1, '5173', null])('refuses port %j', (port) => {
    expect(only({ port })).toEqual([words.projectPort(port)])
  })

  it('refuses the dev server\'s own port as the port start serves on, written or left to the default', () => {
    expect(only({ start: START, port: 5173 })).toEqual([words.projectPortClash(5173)])
    expect(only({ start: { command: 'x', url: 'http://[::1]:4780' } })).toEqual([words.projectPortClash(4780)])
    expect(only({ start: { command: 'x', url: 'http://localhost:4790' } })).toEqual([])
    expect(only({ start: { command: 'x', url: 'http://localhost' } })).toEqual([])
  })
})

describe('the gate key', () => {
  it.each(['page', 'card', 'off'])('takes %s', (gate) => {
    expect(read({ gate })?.gate).toBe(gate)
  })

  it('refuses any other value, and says the three there are', () => {
    expect(only({ gate: 'both' })).toEqual([words.mustBeOneOf('gate', ['page', 'card', 'off'], 'both')])
    expect(only({ gate: true })).toEqual([words.mustBeOneOf('gate', ['page', 'card', 'off'], true)])
  })

  it('may be an object with the mode, the address and the mount, each optional, kept as written', () => {
    for (const gate of [{}, { mode: 'card' }, { address: 'mysite.eth' }, { mount: '/repo' }, { mode: 'off', address: 'ipfs://bafy', mount: '/a/b' }]) {
      expect(read({ build: BUILD, gate })?.gate).toEqual(gate)
    }
  })

  it('refuses a member it does not know, a mode that is not one of the three, and what the visitor page itself would refuse', () => {
    expect(only({ gate: { mode: 'page', colour: 'red' } })).toEqual([words.projectExtraKey('gate', 'colour')])
    expect(only({ gate: { mode: 'both' } })).toEqual([words.mustBeOneOf('gate.mode', ['page', 'card', 'off'], 'both')])
    expect(only({ gate: { address: '' } })).toEqual([words.projectText('gate.address', '')])
    expect(only({ gate: { address: 'mysite.com' } })).toEqual([words.projectGateAddress('mysite.com')])
    expect(only({ gate: { mount: 'repo' } })).toEqual([words.projectGateMount('repo')])
  })

  it('comes to the mode page when nothing is written, and to the members of an object, the mode page where it names none', () => {
    const settings = (gate?: unknown): ProjectSettings => read(gate === undefined ? {} : { gate }) as ProjectSettings
    expect(gateOf(settings())).toEqual({ mode: 'page' })
    expect(gateOf(settings('card'))).toEqual({ mode: 'card' })
    expect(gateOf(settings({ address: 'mysite.eth' }))).toEqual({ mode: 'page', address: 'mysite.eth' })
    expect(gateOf(settings({ mode: 'card', address: 'mysite.eth', mount: '/repo' }))).toEqual({ mode: 'card', address: 'mysite.eth', mount: '/repo' })
  })
})

describe('the listing key and the targeted Orivon', () => {
  it('keeps what the project says', () => {
    const listing = { title: 'T', git: 'https://example.com/g.git', changelog: 'First.', bzz: 'bzz://abc', screenshots: ['a.png'] }
    expect(read({ site: 'web', orivon: 'v0.1.0', listing })).toEqual({ ...DEFAULT_SETTINGS, site: 'web', orivon: 'v0.1.0', listing })
  })

  it('wants text where text is named, an object for the listing and no member it does not know', () => {
    expect(only({ orivon: 4 })).toEqual([words.projectText('orivon', 4)])
    expect(only({ listing: 3 })).toEqual([words.projectObject('listing', 3)])
    expect(only({ listing: { title: 3, screenshots: [1] } })).toEqual([words.projectText('listing.title', 3), words.projectStringList('listing.screenshots', [1])])
    expect(only({ listing: { price: 1 } })).toEqual([words.projectExtraKey('listing', 'price')])
    expect(only({ listing: { git: 'not a repository' } })).toEqual([words.projectGit('not a repository')])
  })
})

describe('the switches of detection and identity', () => {
  it('take true or false and nothing else', () => {
    expect(read({ detectPermissions: false, identifyAsElectron: false })).toMatchObject({ detectPermissions: false, identifyAsElectron: false })
    expect(only({ detectPermissions: 'no' })).toEqual([words.projectBoolean('detectPermissions', 'no')])
    expect(only({ identifyAsElectron: 0 })).toEqual([words.projectBoolean('identifyAsElectron', 0)])
  })

  it('take keepSourceMaps as false when it is left out, true or false when it is written, and nothing else', () => {
    expect(read({})?.keepSourceMaps).toBe(false)
    expect(read({ keepSourceMaps: true })?.keepSourceMaps).toBe(true)
    expect(read({ keepSourceMaps: false })?.keepSourceMaps).toBe(false)
    expect(only({ keepSourceMaps: 'yes' })).toEqual([words.projectBoolean('keepSourceMaps', 'yes')])
    expect(only({ keepSourceMap: true })).toEqual([words.projectExtraKey('', 'keepSourceMap', 'keepSourceMaps')])
  })
})

describe('the framework key', () => {
  it('takes the names the pages use and the id of each row of frameworks.ts', () => {
    for (const name of ['react', 'vue', 'svelte', 'next', 'sveltekit', 'html', 'vite', 'astro', 'plain']) expect(read({ framework: name })?.framework).toBe(name)
    expect(frameworkNames()).toContain('react')
  })

  it('refuses another, naming the one it is a slip of', () => {
    expect(only({ framework: 'reakt' })).toEqual([words.projectFramework('reakt', frameworkNames(), 'react')])
    expect(only({ framework: 'React' })).toEqual([words.projectFramework('React', frameworkNames(), 'react')])
    expect(only({ framework: 'ember' })).toEqual([words.projectFramework('ember', frameworkNames(), undefined)])
    expect(only({ framework: 3 })).toEqual([words.projectFramework(3, frameworkNames(), undefined)])
  })
})

describe('the electron key', () => {
  it('holds the sources, the pages and the commands, and is kept as written', () => {
    expect(read({ electron: ELECTRON })?.electron).toEqual(ELECTRON)
    const more = { main: 'main.js', page: ['static/main.html', 'static/webtorrent.html'], processes: ['packages/desktop-electron/server.ts'], files: ['static/translations'], start: 'pnpm dev' }
    expect(read({ electron: more })?.electron).toEqual(more)
  })

  it('needs main and page, and no build: an app with no build has none', () => {
    expect(read({ electron: { main: 'main.js', page: 'index.html' } })?.electron).toEqual({ main: 'main.js', page: 'index.html' })
    expect(only({ electron: {} })).toEqual([words.required('electron.main'), words.required('electron.page')])
    expect(only({ electron: 'main.js' })).toEqual([words.projectObject('electron', 'main.js')])
  })

  it('refuses an absolute path, a page list that is empty, a command that is not text and a member it does not know', () => {
    expect(only({ electron: { ...ELECTRON, main: '/main.js' } })).toEqual([words.projectPath('electron.main', '/main.js')])
    expect(only({ electron: { ...ELECTRON, page: [] } })).toEqual([words.projectElectronPage([])])
    expect(only({ electron: { ...ELECTRON, build: 3 } })).toEqual([words.projectText('electron.build', 3)])
    expect(only({ electron: { ...ELECTRON, processes: ['C:\\server.ts'] } })).toEqual([words.projectPaths('electron.processes', ['C:\\server.ts'])])
    expect(only({ electron: { ...ELECTRON, preloads: 'x.js' } })).toEqual([words.projectExtraKey('electron', 'preloads', 'preload')])
  })
})

describe('a slip of a key', () => {
  it('is named with the key it resembles: the same but for case, or an edit or two away', () => {
    expect(nearestOf('detectPermission', ['detectPermissions', 'identifyAsElectron'])).toBe('detectPermissions')
    expect(nearestOf('Framework', ['framework'])).toBe('framework')
    expect(nearestOf('capabilites', ['capabilities'])).toBe('capabilities')
    expect(nearestOf('dev', ['start', 'port'])).toBeUndefined()
    expect(nearestOf('sdk', ['site'])).toBeUndefined()
  })
})
