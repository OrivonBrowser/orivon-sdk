// The Vite adapter over a real Vite: the one this repository's own tools install, linked into a project that imports Node
// built-ins from its page and from a CommonJS package, with a small shim folder in place of the real one.
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { AdapterFailure } from '../src/adapters/failure.ts'
import { viteAdapter } from '../src/adapters/vite.ts'
import type { AdapterContext } from '../src/adapters/types.ts'
import { problem } from '../src/findings.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { SMALL_NOTICE, folderOf, smallShim, withNodeEnv } from './adapter-support.ts'

const VITE = join(REPO_ROOT, 'node_modules/vite')
const PAGE = '<!doctype html>\n<html><head><title>t</title></head><body><div id="root"></div><script type="module" src="/src/main.js"></script></body></html>\n'
const MAIN = "import fs from 'node:fs'\nimport { join } from 'path'\nimport dep from 'cjs-dep'\ndocument.title = [fs.name, join('a', 'b'), dep.kind].join(' ')\n"
const FILES = {
  'orivon.json': '{ "framework": "vite" }',
  'package.json': '{ "name": "acme-shop", "version": "1.0.0", "dependencies": { "cjs-dep": "1.0.0" } }',
  'index.html': PAGE,
  'src/main.js': MAIN,
  'node_modules/cjs-dep/package.json': '{ "name": "cjs-dep", "version": "1.0.0", "main": "index.js" }',
  'node_modules/cjs-dep/index.js': "const events = require('events')\nmodule.exports = { kind: events.name }\n"
}

function viteProject (files: Readonly<Record<string, string>>, withVite = true): Project {
  const dir = folderOf(files)
  if (withVite) {
    mkdirSync(join(dir, 'node_modules'), { recursive: true })
    symlinkSync(VITE, join(dir, 'node_modules/vite'), 'junction')
  }
  return loadProject(dir).project as Project
}

function contextOf (project: Project, mode: 'start' | 'build', shim: string): AdapterContext & { lines: string[] } {
  const lines: string[] = []
  return { project, mode, shim, log: (line) => { lines.push(line) }, lines }
}

const scripts = (folder: string): string => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js')).map((name) => readFileSync(join(folder, name), 'utf8')).join('\n')
const count = (text: string, part: string): number => text.split(part).length - 1

describe.skipIf(!existsSync(VITE))('the Vite adapter', () => {
  const shim = smallShim()

  it('builds the project through its own Vite into .orivon/raw, with the shim in place of each built-in and the shim\'s notice kept', async () => {
    const project = viteProject(FILES)
    const ctx = contextOf(project, 'build', shim)
    const { rawDir } = await viteAdapter.build(ctx)
    expect(rawDir).toBe(join(project.stateDir, 'raw'))
    expect(existsSync(join(rawDir, 'index.html'))).toBe(true)
    const code = scripts(rawDir)
    expect(code).toContain('small-shim:')
    expect(code).not.toContain('__vite-browser-external')
    expect(code).not.toContain('externalized for browser compatibility')
    expect(count(code, SMALL_NOTICE)).toBe(1)
    expect(ctx.lines[0]).toMatch(/^> Vite \d+\.\d+\.\d+\S* build$/)
    expect(existsSync(join(project.dir, 'dist'))).toBe(false)
  }, 60_000)

  it.each(['test', 'development', 'staging', 'production', undefined])('builds for production whatever NODE_ENV the shell has (%s), and leaves NODE_ENV as it found it', async (value) => {
    const project = viteProject({ ...FILES, 'src/main.js': "if (process.env.NODE_ENV !== 'production') document.title = 'DEVELOPMENT-ONLY'\ndocument.body.id = process.env.NODE_ENV\n" })
    const code = await withNodeEnv(value, async () => {
      const { rawDir } = await viteAdapter.build(contextOf(project, 'build', shim))
      expect(process.env['NODE_ENV']).toBe(value)
      return scripts(rawDir)
    })
    expect(code).not.toContain('DEVELOPMENT-ONLY')
    expect(code).toMatch(/["'`]production["'`]/)
  }, 60_000)

  it('starts a development server whatever NODE_ENV the shell has, as it did', async () => {
    const project = viteProject({ ...FILES, 'src/main.js': "document.body.id = process.env.NODE_ENV\n" })
    const started = await withNodeEnv('test', () => viteAdapter.start(contextOf(project, 'start', shim)))
    try {
      expect(await (await fetch(`${started.upstream}/src/main.js`)).text()).toContain('"test"')
    } finally {
      await started.close()
    }
  }, 60_000)

  it('stops on a built-in the shim has no module for, with the file that imports it and the shim\'s sentence', async () => {
    const project = viteProject({ ...FILES, 'src/main.js': "import cluster from 'node:cluster'\nconsole.log(cluster)\n" })
    const failed = await viteAdapter.build(contextOf(project, 'build', shim)).then(() => undefined, (error: unknown) => error)
    expect(failed).toBeInstanceOf(AdapterFailure)
    expect((failed as AdapterFailure).findings).toEqual([problem('src/main.js:1', words.adaptersUnmapped('node:cluster'))])
  }, 60_000)

  it('serves the project from this computer alone, at the port Vite took, with the shim\'s file for a built-in', async () => {
    const project = viteProject(FILES)
    const started = await viteAdapter.start(contextOf(project, 'start', shim))
    try {
      expect(started.upstream).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
      const page = await fetch(`${started.upstream}/`)
      expect(page.status).toBe(200)
      const main = await (await fetch(`${started.upstream}/src/main.js`)).text()
      expect(main).toContain('dist/node/fs.js')
      expect(main).toContain('dist/node/path.js')
      expect(main).not.toContain('__vite-browser-external')
      // The package Vite bundles ahead of time asks for the same file of the shim the page does: one copy of a module, never one inside the bundled package.
      const bundled = /["'](\/node_modules\/\.vite\/deps\/cjs-dep\.js[^"']*)["']/.exec(main)?.[1]
      expect(bundled).toBeDefined()
      const dep = await (await fetch(`${started.upstream}${bundled as string}`)).text()
      expect(dep).toContain('dist/node/events.js')
      expect(dep).not.toContain('small-shim:')
      expect(dep).not.toContain('browser-external')
    } finally {
      await started.close()
    }
    await expect(fetch(`${started.upstream}/`)).rejects.toThrow()
  }, 60_000)

  it('says that the project has no Vite when none is installed in it', async () => {
    const project = viteProject(FILES, false)
    for (const call of [viteAdapter.build(contextOf(project, 'build', shim)), viteAdapter.start(contextOf(project, 'start', shim))]) {
      await expect(call).rejects.toMatchObject({ findings: [problem('package.json', words.adaptersNoVite)] })
    }
  })
})
