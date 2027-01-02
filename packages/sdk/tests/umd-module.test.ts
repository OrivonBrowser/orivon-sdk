// A package whose `main` is UMD that hands `require` to its factory, beside a `module` build (jsonc-parser is one): a part
// of an Electron app is bundled from the `module` build, since the files the UMD one requires would be missing at run time.
import { join } from 'node:path'
import vm from 'node:vm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import type { WritingBundler } from '../src/bundle/own-bundler.ts'
import type { Project } from '../src/project.ts'
import { SHIM, folder, pageInput, projectOf, read } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const UMD = '(function (factory) {\n  if (typeof module === "object") { const v = factory(require, exports); if (v !== undefined) module.exports = v }\n})(function (require, exports) { exports.parse = require("./impl/parse").parse })\n'
const FILES = {
  'main.js': "import { parse } from 'umd-pkg'\nimport { kept } from 'cjs-pkg'\nglobalThis.out = [parse(), kept]\n",
  'required.js': "const pkg = require('umd-pkg')\nglobalThis.required = pkg.parse()\n",
  'node_modules/umd-pkg/package.json': '{ "name": "umd-pkg", "version": "1.0.0", "main": "./umd/main.js", "module": "./esm/main.js" }',
  'node_modules/umd-pkg/umd/main.js': UMD,
  'node_modules/umd-pkg/umd/impl/parse.js': "exports.parse = () => 'from umd'\n",
  'node_modules/umd-pkg/esm/main.js': "export const parse = () => 'from the module build'\n",
  'node_modules/cjs-pkg/package.json': '{ "name": "cjs-pkg", "version": "1.0.0", "main": "./main.js", "module": "./module.js" }',
  'node_modules/cjs-pkg/main.js': "exports.kept = 'from main'\n",
  'node_modules/cjs-pkg/module.js': "export const kept = 'from module'\n"
}

describe('a package whose main is UMD and that has a module build', () => {
  let project: Project
  let bundler: WritingBundler

  beforeAll(async () => {
    project = projectOf(FILES)
    bundler = await ownBundler(project, SHIM)
  })

  afterAll(async () => {
    await bundler.close()
  })

  it('is bundled from the module build in a part of an app, and any other package from its main', async () => {
    const out = folder()
    const built = await bundler.bundle({ ...pageInput({ main: join(project.dir, 'main.js') }, out, 'iife'), role: 'main' })
    expect(built.problems).toEqual([])
    const text = read(out, built.files['main'])
    expect(text).toContain('from the module build')
    expect(text).not.toContain('./impl/parse')
    expect(text).toContain('from main')
    expect(text).not.toContain('from module\'')
  })

  it('is bundled from it for a require too, and what the require answers holds the names', async () => {
    const out = folder()
    const built = await bundler.bundle({ ...pageInput({ required: join(project.dir, 'required.js') }, out, 'iife'), role: 'main' })
    expect(built.problems).toEqual([])
    const globals: Record<string, unknown> = {}
    const context = vm.createContext(globals)
    vm.runInContext(read(out, built.files['required']), context)
    expect(context['required']).toBe('from the module build')
  })
})
