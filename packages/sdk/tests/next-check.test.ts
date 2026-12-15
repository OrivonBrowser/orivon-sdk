// What a Next.js project still lacks for the SDK's build, read from its files before Next.js runs: one problem for each setting,
// naming the file, the line where it goes when the file shows one, and the line to add. A project from the template lacks none.
// A configuration the file does not show whole (an export read from another file, an `output` that is computed) is not asked for:
// Next.js runs, and the adapter says what it lacks after.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { nextSettingsMissing } from '../src/adapters/next-check.ts'
import { problem } from '../src/findings.ts'
import { SDK_VERSION } from '../src/version.ts'
import * as words from '../src/words.ts'
import { projectOf } from './adapter-support.ts'

const TEMPLATE = (file: string): string => readFileSync(fileURLToPath(new URL(`../../../templates/web3site-next/${file}`, import.meta.url)), 'utf8')
/** The package.json of a project that installed `orivon-sdk`, as `init` writes it in a new one. */
const WITH_SDK = JSON.stringify({ name: 'shop', version: '1.0.0', dependencies: { next: '16.5.1' }, devDependencies: { 'orivon-sdk': SDK_VERSION } })
const WITHOUT_SDK = JSON.stringify({ name: 'shop', version: '1.0.0', dependencies: { next: '16.5.1' } })
/** The configuration `create-next-app` writes in TypeScript. */
const CREATED = `import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
};

export default nextConfig;
`
const wrapped = (settings: string): string => `import { withOrivon } from 'orivon-sdk/next'\n\nexport default withOrivon(${settings})\n`

const missing = async (files: Readonly<Record<string, string>>): Promise<unknown> => nextSettingsMissing(projectOf({ 'orivon.json': '{ "framework": "next" }', ...files }))

describe('the settings a Next.js project lacks for the SDK\'s build', () => {
  it('finds none in a project from the template', async () => {
    expect(await missing({ 'package.json': WITH_SDK, 'next.config.ts': TEMPLATE('next.config.ts') })).toEqual([])
  })

  it('names each setting a configuration create-next-app wrote lacks, with its line and the line to add, and orivon-sdk where package.json lacks it', async () => {
    expect(await missing({ 'package.json': WITHOUT_SDK, 'next.config.ts': CREATED })).toEqual([
      problem('next.config.ts:7', words.adaptersNextWrap('nextConfig', false)),
      problem('next.config.ts:3', words.adaptersNextNoExport),
      problem('package.json', words.adaptersNextNoSdk(SDK_VERSION, 'next.config.ts'))
    ])
    expect(words.adaptersNextWrap('nextConfig', false)).toContain("export default withOrivon(nextConfig), with import { withOrivon } from 'orivon-sdk/next' at the top")
    expect(words.adaptersNextNoSdk(SDK_VERSION, 'next.config.ts')).toContain(`add "orivon-sdk": "${SDK_VERSION}" to devDependencies`)
  })

  it('writes the lines of CommonJS for a configuration that sets module.exports, and of an export for one with an object of its own', async () => {
    expect(await missing({ 'package.json': WITH_SDK, 'next.config.js': "/** @type {import('next').NextConfig} */\nconst nextConfig = {\n  output: 'export',\n}\n\nmodule.exports = nextConfig\n" }))
      .toEqual([problem('next.config.js:6', words.adaptersNextWrap('nextConfig', true))])
    expect(words.adaptersNextWrap('nextConfig', true)).toContain("module.exports = withOrivon(nextConfig), with const { withOrivon } = require('orivon-sdk/next') at the top")
    expect(await missing({ 'package.json': WITH_SDK, 'next.config.mjs': "export default { output: 'export' }\n" }))
      .toEqual([problem('next.config.mjs:1', words.adaptersNextWrap("{ output: 'export' }", false))])
  })

  it('finds withOrivon around the export however the configuration reaches it: in a variable, inside another plugin, in a function of the phase', async () => {
    for (const config of [
      "import { withOrivon } from 'orivon-sdk/next'\nconst nextConfig = withOrivon({ output: 'export' })\nexport default nextConfig\n",
      "import { withOrivon } from 'orivon-sdk/next'\nimport createMDX from '@next/mdx'\nconst withMDX = createMDX({})\nexport default withMDX(withOrivon({ output: 'export' }))\n",
      "import { withOrivon } from 'orivon-sdk/next'\nexport default (phase) => withOrivon({ output: 'export', distDir: phase })\n",
      "const { withOrivon } = require('orivon-sdk/next')\nmodule.exports = withOrivon({ output: 'export' })\n",
      "import { withOrivon } from 'orivon-sdk/next'\nimport createMDX from '@next/mdx'\nconst plugins = [withOrivon, createMDX({})]\nexport default plugins.reduce((config, plugin) => plugin(config), { output: 'export' })\n"
    ]) expect(await missing({ 'package.json': WITH_SDK, 'next.config.mjs': config }), config).toEqual([])
  })

  it('asks for withOrivon in a configuration that is the file\'s own, whatever its settings import, and not where withOrivon is only imported', async () => {
    const own = "import { headers } from './headers.mjs'\n\nexport default { output: 'export', headers }\n"
    expect(await missing({ 'package.json': WITH_SDK, 'next.config.mjs': own })).toEqual([problem('next.config.mjs:3', words.adaptersNextWrap("{ output: 'export', headers }", false))])
    const imported = "import { withOrivon } from 'orivon-sdk/next'\n\nexport default { output: 'export' }\n"
    expect(await missing({ 'package.json': WITH_SDK, 'next.config.mjs': imported })).toEqual([problem('next.config.mjs:3', words.adaptersNextWrap("{ output: 'export' }", false))])
  })

  it('asks for output: \'export\' in place of another output, at the line of the one written', async () => {
    expect(await missing({ 'package.json': WITH_SDK, 'next.config.mjs': wrapped("{\n  reactStrictMode: true,\n  output: 'standalone',\n}") }))
      .toEqual([problem('next.config.mjs:5', words.adaptersNextOtherOutput("'standalone'"))])
  })

  it('asks for no output it cannot read: a value computed, an object spread into the configuration, a configuration from another file', async () => {
    for (const config of [
      wrapped("{ output: process.env.EXPORT === '1' ? 'export' : undefined }"),
      "import { withOrivon } from 'orivon-sdk/next'\nimport base from './base.config.mjs'\nexport default withOrivon({ ...base })\n",
      "import { withOrivon } from 'orivon-sdk/next'\nimport { makeConfig } from './config/next.mjs'\nexport default withOrivon(makeConfig())\n"
    ]) expect(await missing({ 'package.json': WITH_SDK, 'next.config.mjs': config }), config).toEqual([])
    expect(await missing({ 'package.json': WITH_SDK, 'next.config.mjs': "export { default } from './config/next.mjs'\n" })).toEqual([])
  })

  it('asks to remove cacheComponents and partialPrefetching, each at its line: a static export stops with them', async () => {
    expect(await missing({ 'package.json': WITH_SDK, 'next.config.mjs': wrapped("{\n  output: 'export',\n  cacheComponents: true,\n  partialPrefetching: true,\n}") })).toEqual([
      problem('next.config.mjs:5', words.adaptersNextRemove('cacheComponents')),
      problem('next.config.mjs:6', words.adaptersNextRemove('partialPrefetching'))
    ])
    expect(await missing({ 'package.json': WITH_SDK, 'next.config.mjs': wrapped("{ output: 'export', cacheComponents: false }") })).toEqual([])
  })

  it('names the file to write when the project has no configuration, or one that exports nothing', async () => {
    const wanted = (file: string): unknown[] => [problem(file, words.adaptersNextWrap("{ output: 'export' }", false)), problem(file, words.adaptersNextNoExport)]
    expect(await missing({ 'package.json': WITH_SDK })).toEqual(wanted('next.config.mjs'))
    expect(await missing({ 'package.json': WITH_SDK, 'next.config.mjs': '' })).toEqual(wanted('next.config.mjs'))
  })

  it('takes orivon-sdk as there when a dependency list names it or the project resolves it, and asks for no package withOrivon is not imported from', async () => {
    const config = wrapped("{ output: 'export' }")
    expect(await missing({ 'package.json': JSON.stringify({ name: 'shop', dependencies: { next: '16.5.1', 'orivon-sdk': '^0.1.0' } }), 'next.config.mjs': config })).toEqual([])
    expect(await missing({
      'package.json': WITHOUT_SDK,
      'next.config.mjs': config,
      'node_modules/orivon-sdk/package.json': JSON.stringify({ name: 'orivon-sdk', type: 'module', exports: { './next': { default: './next.js' } } }),
      'node_modules/orivon-sdk/next.js': 'export const withOrivon = (config) => config\n'
    })).toEqual([])
    expect(await missing({ 'package.json': WITHOUT_SDK, 'next.config.mjs': "import { withOrivon } from './with-orivon.mjs'\nexport default withOrivon({ output: 'export' })\n" })).toEqual([])
  })
})
