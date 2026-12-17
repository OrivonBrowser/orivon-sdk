// A package's `browser` field says what a page loads where the package asks for a Node built-in: nothing (`false`), or a file. The
// plugin and detection read the same field, so what the built page runs is what detection read: a package whose field turns `fs`
// off or into a file of its own is neither sent the shim's `fs` nor declared to use it. A name the field does not mention, a name
// written with `node:`, and the project's own code go to the shim as they did.
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { orivon } from '../src/adapters/vite-plugin.ts'
import { viteAdapter } from '../src/adapters/vite.ts'
import type { AdapterContext } from '../src/adapters/types.ts'
import { detect } from '../src/detect/index.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { folderOf, smallShim } from './adapter-support.ts'

const VITE = join(REPO_ROOT, 'node_modules/vite')
const CLIENT = { environment: { config: { consumer: 'client' } } }
const SERVER = { environment: { config: { consumer: 'server' } } }
const PAGE = '<!doctype html>\n<html><head><title>t</title></head><body><script type="module" src="/src/main.js"></script></body></html>\n'

/** A package that asks for `fs` and for `path`, whose `browser` field is `browser`. */
const packageOf = (name: string, browser: unknown): Record<string, string> => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', main: 'index.js', ...(browser === undefined ? {} : { browser }) }),
  [`node_modules/${name}/index.js`]: "const fs = require('fs')\nconst path = require('path')\nexports.read = () => [typeof fs.readFileSync, path.join('a', 'b')].join(' ')\n",
  [`node_modules/${name}/fs-browser.js`]: "module.exports = { readFileSync: () => 'MAPPED-FILE-FS-STAND-IN' }\n"
})

const SITE = {
  'orivon.json': '{ "framework": "vite" }',
  'package.json': '{ "name": "acme-shop", "version": "1.0.0" }',
  'index.html': PAGE
}

describe('the plugin and a package\'s browser field', () => {
  const shim = smallShim()
  const plugin = orivon({ shim })
  const site = folderOf({
    'src/main.js': '',
    ...packageOf('turned-off', { fs: false }),
    ...packageOf('mapped', { fs: './fs-browser.js', 'path/posix': false }),
    ...packageOf('plain', undefined),
    ...packageOf('relative-only', { './lib/server.js': false })
  })
  const from = (name: string): string => join(site, 'node_modules', name, 'index.js')

  it('leaves a name the package\'s field turns off, or maps to a file, to the bundler that reads the field', () => {
    expect(plugin.resolveId.call(CLIENT, 'fs', from('turned-off'), {})).toBeNull()
    expect(plugin.resolveId.call(CLIENT, 'fs', from('mapped'), {})).toBeNull()
    expect(plugin.resolveId.call(undefined, 'fs', `${from('turned-off')}?v=1`)).toBeNull()
  })

  it('still sends the other names of that package, a name written with node:, and a package with no such field to the shim', () => {
    expect(plugin.resolveId.call(CLIENT, 'path', from('turned-off'), {})).toBe(join(shim, 'dist/node/path.js'))
    expect(plugin.resolveId.call(CLIENT, 'node:fs', from('turned-off'), {})).toBe(join(shim, 'dist/node/fs.js'))
    expect(plugin.resolveId.call(CLIENT, 'fs', from('plain'), {})).toBe(join(shim, 'dist/node/fs.js'))
    expect(plugin.resolveId.call(CLIENT, 'fs', from('relative-only'), {})).toBe(join(shim, 'dist/node/fs.js'))
  })

  it('sends the project\'s own code to the shim, whatever its own package.json says, and a server build to Node', () => {
    const own = folderOf({ 'package.json': '{ "name": "own", "browser": { "fs": false } }', 'src/main.js': '' })
    expect(plugin.resolveId.call(CLIENT, 'fs', join(own, 'src/main.js'), {})).toBe(join(shim, 'dist/node/fs.js'))
    expect(plugin.resolveId.call(SERVER, 'fs', from('turned-off'), {})).toBeNull()
  })
})

describe.skipIf(!existsSync(VITE))('a build over packages with a browser field', () => {
  const shim = smallShim()

  const built = async (files: Record<string, string>): Promise<{ code: string, project: Project }> => {
    const dir = folderOf({ ...SITE, 'src/main.js': "import { read } from 'pkg'\ndocument.title = read()\n", ...files })
    mkdirSync(join(dir, 'node_modules'), { recursive: true })
    symlinkSync(VITE, join(dir, 'node_modules/vite'), 'junction')
    const project = loadProject(dir).project as Project
    const lines: string[] = []
    const context: AdapterContext = { project, mode: 'build', shim, log: (line) => { lines.push(line) } }
    const { rawDir } = await viteAdapter.build(context)
    const code = readdirSync(rawDir, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js')).map((name) => readFileSync(join(rawDir, name), 'utf8')).join('\n')
    return { code, project }
  }

  it('gives a package whose field turns fs off none: the shim\'s fs is not in the page, and detection declares no fs', async () => {
    const { code, project } = await built(packageOf('pkg', { fs: false, path: false }))
    expect(code).not.toContain('small-shim:')
    expect((await detect(project)).uses.map((use) => use.module)).not.toContain('fs')
  }, 60_000)

  it('gives a package whose field maps fs to a file of its own that file, and the shim\'s path for what it does not map', async () => {
    const { code, project } = await built(packageOf('pkg', { fs: './fs-browser.js' }))
    expect(code).toContain('MAPPED-FILE-FS-STAND-IN')
    expect(code).toContain('small-shim:')
    expect(code).not.toContain('small-shim-cjs:')
    expect((await detect(project)).uses.map((use) => use.module)).not.toContain('fs')
  }, 60_000)

  it('gives a package with no such field the shim\'s fs, and detection declares it', async () => {
    const { code, project } = await built(packageOf('pkg', undefined))
    expect(code).not.toContain('MAPPED-FILE-FS-STAND-IN')
    expect(code).toContain('small-shim:')
    expect((await detect(project)).uses.some((use) => use.module === 'fs')).toBe(true)
  }, 60_000)

  it('serves the same to the development server: the dependency Vite bundles ahead of time imports the package\'s own file, and nothing of the shim', async () => {
    const dir = folderOf({ ...SITE, 'src/main.js': "import { read } from 'pkg'\ndocument.title = read()\n", ...packageOf('pkg', { fs: './fs-browser.js', path: false }) })
    mkdirSync(join(dir, 'node_modules'), { recursive: true })
    symlinkSync(VITE, join(dir, 'node_modules/vite'), 'junction')
    const project = loadProject(dir).project as Project
    const started = await viteAdapter.start({ project, mode: 'start', shim, log: () => undefined })
    try {
      const main = await (await fetch(`${started.upstream}/src/main.js`)).text()
      const bundled = /["'](\/node_modules\/\.vite\/deps\/pkg\.js[^"']*)["']/.exec(main)?.[1]
      expect(bundled).toBeDefined()
      const dep = await (await fetch(`${started.upstream}${bundled as string}`)).text()
      expect(dep).toContain('/node_modules/pkg/fs-browser.js')
      expect(dep).toContain('__vite-browser-external')
      expect(dep).not.toContain('dist/node/fs.js')
      expect(dep).not.toContain('dist/node/path.js')
    } finally {
      await started.close()
    }
  }, 60_000)
})
