// What a plugin's files and package give: a dot-name is refused, a file may take the place of a folder an earlier build left,
// the record sees every file of a plugin's package, and `sources()` gives no built file.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sourceDigest } from '../src/bundle/build-source.ts'
import { NOTHING_BUILT, buildPlugins } from '../src/plugins/build.ts'
import { loadPlugins } from '../src/plugins/find.ts'
import { placePlugins } from '../src/plugins/place.ts'
import { projectSources } from '../src/plugins/sources.ts'
import * as words from '../src/words.ts'
import { projectOf } from './own-bundler-support.ts'
import { installPlugin, packageWith, setupCode } from './plugins-support.ts'

const app = (files: Record<string, string> = {}) => projectOf({ 'orivon.json': '{ "framework": "html" }\n', 'index.html': '<p>x</p>\n', 'package.json': packageWith({ dependencies: ['p'] }), ...files })

describe('a plugin\'s files', () => {
  it('are refused below a name that starts with a dot', async () => {
    const project = app()
    installPlugin(project.dir, 'p', setupCode(`return { build: async () => ({ files: { '.data/x.txt': Buffer.from('1') } }) }`))
    const made = await buildPlugins(project, await loadPlugins(project, { mode: 'build', env: {} }))
    expect(made.built).toBeUndefined()
    expect(made.findings.map((one) => one.what)).toEqual([words.pluginDotName('.data/x.txt')])
  })

  it('take the place of a file or a folder an earlier build left', () => {
    const out = app().dir
    const give = (path: string) => placePlugins(out, { ...NOTHING_BUILT, files: new Map([['p', new Map([[path, Buffer.from(path)]])]]) })
    for (const path of ['w.txt', 'w.txt/inner.txt', 'w.txt']) {
      expect(give(path).findings).toEqual([])
      expect(readFileSync(join(out, 'orivon-plugins/p', path), 'utf8')).toBe(path)
    }
    expect(existsSync(join(out, 'orivon-plugins/p/w.txt/inner.txt'))).toBe(false)
  })

  it('are all of its package in what the record holds', () => {
    const project = app()
    installPlugin(project.dir, 'p', setupCode('return {}'))
    writeFileSync(join(project.dir, 'node_modules/p/one.js'), 'export default 1\n')
    const before = sourceDigest(project)
    writeFileSync(join(project.dir, 'node_modules/p/one.js'), 'export default 2\n')
    expect(sourceDigest(project)).not.toBe(before)
  })
})

describe('the sources a plugin reads', () => {
  it('hold no built file: the build\'s output, dist and what electron-builder writes', () => {
    const project = projectOf({
      'orivon.json': '{ "build": { "command": "node b.mjs", "output": "built" } }\n',
      'package.json': JSON.stringify({ devDependencies: { 'electron-builder': '1' } }),
      'b.js': '', 'built/a.js': '', 'dist/old.js': '', 'release/x.js': '', 'src/a.js': ''
    })
    expect(projectSources(project).map((one) => one.path)).toEqual(['b.js', 'src/a.js'])
  })

  it('keep a folder that holds a part orivon.json names', () => {
    const project = projectOf({ 'orivon.json': '{ "electron": { "main": "dist/main.js", "page": "index.html" } }\n', 'index.html': '', 'dist/main.js': '' })
    mkdirSync(join(project.dir, 'src'), { recursive: true })
    expect(projectSources(project).map((one) => one.path)).toEqual(['dist/main.js'])
  })
})
