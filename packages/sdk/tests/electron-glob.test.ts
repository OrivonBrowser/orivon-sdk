// Vite's `import.meta.glob` in the source of an Electron app, bundled with the real bundler, the real shim and a real Vite, and run.
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readdirSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import * as words from '../src/words.ts'
import { app, run } from './electron-imports-support.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { partsOf, said } from './electron-parts-support.ts'
import { projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

/** Vite where a project that builds with it has it. */
function withVite (project: ReturnType<typeof projectOf>): ReturnType<typeof projectOf> {
  const vite = dirname(createRequire(import.meta.url).resolve('vite/package.json'))
  mkdirSync(join(project.dir, 'node_modules'), { recursive: true })
  symlinkSync(vite, join(project.dir, 'node_modules/vite'), 'junction')
  return project
}

const SKILLS = { 'skills/a.md': 'first', 'skills/deep/b.md': 'second', 'skills/skip.md': 'no', 'mods/one.js': "export default 'one'\n", 'mods/two.js': "export default 'two'\n" }

describe.skipIf(!SHIM_BOOTS)('import.meta.glob in the source of an app', () => {
  it('is replaced by the files that match: eager, ?raw, the default, several patterns, a ! pattern, and lazy ones', async () => {
    const main = [
      'const raw = import.meta.glob<string>(',
      "  ['./skills/**/*.md', '!./skills/skip.md'],",
      "  { query: '?raw', import: 'default', eager: true }",
      ')',
      "const lazy = import.meta.glob('./mods/*.js', { import: 'default' })",
      'const dir: string = __dirname',
      'Promise.all(Object.values(lazy).map((load) => load())).then((mods) => { globalThis.__result = { raw, mods, names: Object.keys(lazy), dir } })',
      ''
    ].join('\n')
    const files = { ...app('', SKILLS), 'orivon.json': JSON.stringify({ electron: { main: 'main.ts', page: 'index.html' } }), 'main.ts': main }
    const made = await partsOf(withVite(projectOf(files)))
    expect(said(made.findings, 'problem')).toEqual([])
    expect(run(made)).toEqual({ raw: { './skills/a.md': 'first', './skills/deep/b.md': 'second' }, mods: ['one', 'two'], names: ['./mods/one.js', './mods/two.js'], dir: '/app' })
  })

  it('in a form that is not carried is a problem at the line that calls', async () => {
    const files = app("const pattern = './x/*'\n\nimport.meta.glob(pattern)\nimport.meta.glob('./mods/*.js', { query: '?url', eager: true })\n", SKILLS)
    const made = await partsOf(withVite(projectOf(files)))
    const problems = said(made.findings, 'problem')
    expect(problems.map((one) => one.file)).toEqual(['main.js:3', 'main.js:4'])
    expect(problems[1]?.what).toBe(words.electronGlobRefused(words.electronGlobQuery('?url')))
  })

  it('with a Vite that cannot load says what is wrong with it, not that none is installed', async () => {
    const files = { ...app("globalThis.__result = import.meta.glob('./mods/*.js')\n", SKILLS), 'node_modules/vite/package.json': '{ "name": "vite", "version": "0.0.0", "type": "module", "exports": "./index.js" }', 'node_modules/vite/index.js': "throw new Error('the native part is not installed')\n" }
    const made = await partsOf(projectOf(files))
    expect(said(made.findings, 'problem')).toEqual([{ file: 'main.js:1', what: words.electronGlobViteBroken('the native part is not installed') }])
  })

  it('with no Vite to ask is a problem at the line that calls', async () => {
    const made = await partsOf(projectOf(app("globalThis.__result = import.meta.glob('./mods/*.js')\n", SKILLS)))
    expect(said(made.findings, 'problem')).toEqual([{ file: 'main.js:1', what: words.electronGlobNoVite }])
    expect(made.parts).toBeUndefined()
    expect(existsSync(join(made.outDir, 'orivon-electron')) ? readdirSync(join(made.outDir, 'orivon-electron')) : []).toEqual([])
  })
})
