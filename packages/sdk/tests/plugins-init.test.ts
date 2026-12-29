// `init` in a folder a plugin starts (`orivon.init` of its package.json): its questions are asked and answered by flags, and
// what it answers is written into package.json, which keeps what it already has.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import { suggestedFor } from '../src/plugins/init.ts'
import { SDK_VERSION } from '../src/version.ts'
import { folderOf } from './adapter-support.ts'

const INIT = `export default {
  api: 1,
  flags: ['colour'],
  claims: ({ files }) => files.includes('thing.data'),
  async init ({ ask, say }) {
    say('looked')
    const colour = await ask({ key: 'colour', label: 'Colour', fallback: 'blue', check: (value) => (value === 'red' || value === 'blue' ? undefined : 'red or blue') })
    return colour === undefined ? { findings: [{ level: 'problem', file: 'package.json', what: 'no colour' }] } : { package: { paint: { colour } } }
  }
}
`
const project = (extra: Record<string, string> = {}): string => folderOf({
  'thing.data': 'x',
  'package.json': JSON.stringify({ name: 'mine', version: '1.0.0', devDependencies: { 'orivon-sdk': '*', 'orivon-plugin-paint': '1.0.0' } }),
  'node_modules/orivon-sdk/package.json': '{ "name": "orivon-sdk", "version": "0.0.0" }',
  'node_modules/orivon-plugin-paint/package.json': JSON.stringify({ name: 'orivon-plugin-paint', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js', init: './init.js' } }),
  'node_modules/orivon-plugin-paint/plugin.js': 'export default { api: 1, setup () { return {} } }\n',
  'node_modules/orivon-plugin-paint/init.js': INIT,
  ...extra
})

async function init (cwd: string, ...argv: string[]): Promise<{ code: number, out: string, err: string }> {
  const out: string[] = []
  const err: string[] = []
  const code = await main(['init', ...argv], { cwd, env: {}, out: (line) => out.push(line), err: (line) => err.push(line) })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const packageOf = (cwd: string): Record<string, unknown> => JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as Record<string, unknown>

describe('init in a folder a plugin starts', () => {
  it('writes what the plugin answers and the scripts, and keeps the rest of package.json', async () => {
    const cwd = project()
    const ran = await init(cwd)
    expect(ran.code, ran.out + ran.err).toBe(0)
    expect(packageOf(cwd)).toMatchObject({ name: 'mine', paint: { colour: 'blue' }, scripts: { start: 'orivon-sdk start', build: 'orivon-sdk build' } })
    expect(ran.out).toContain('looked')
  })

  it('takes a flag for a question, and runs again on a project it wrote', async () => {
    const cwd = project()
    expect((await init(cwd, '--colour', 'red')).code).toBe(0)
    const again = await init(cwd, '--colour', 'red')
    expect(again.code, again.out + again.err).toBe(0)
    expect(packageOf(cwd)['paint']).toEqual({ colour: 'red' })
  })

  it('refuses an answer the plugin refuses, and a flag it has no question for', async () => {
    const cwd = project()
    const wrong = await init(cwd, '--colour', 'green')
    expect(wrong.code).toBe(1)
    expect(wrong.out).toContain('red or blue')
    expect(packageOf(cwd)['paint']).toBeUndefined()
    expect((await init(cwd, '--shape', 'round')).code).toBe(2)
  })

  it('leaves a folder with a page of its own to the other ways of init', async () => {
    const cwd = project()
    writeFileSync(join(cwd, 'index.html'), '<!doctype html><title>Own</title>\n')
    await init(cwd, '--yes')
    expect(packageOf(cwd)['paint']).toBeUndefined()
  })

  it('says how to install the plugin a folder is for, and installs and writes nothing itself', async () => {
    const jar = folderOf({ 'app.jar': 'x' })
    const ran = await init(jar)
    expect(ran.code).toBe(1)
    expect(ran.out).toContain(`npm install --save-dev orivon-sdk@^${SDK_VERSION} orivon-jvm-wasm`)
    expect(readdirSync(jar)).toEqual(['app.jar'])
    const other = await init(folderOf({ 'app.jar': 'x', 'pnpm-lock.yaml': '', 'package.json': '{ "name": "mine", "devDependencies": { "orivon-sdk": "*" } }' }), '--plugin', './mine.tgz')
    expect(other.out).toContain('pnpm add -D ./mine.tgz')
  })

  it('suggests a plugin only for the files it names', () => {
    expect(suggestedFor(['app.jar'])?.name).toBe('orivon-jvm-wasm')
    expect(suggestedFor(['pom.xml'])?.name).toBe('orivon-jvm-wasm')
    expect(suggestedFor(['build.gradle.kts'])?.name).toBe('orivon-jvm-wasm')
    expect(suggestedFor(['index.html', 'package.json'])).toBeUndefined()
  })
})
