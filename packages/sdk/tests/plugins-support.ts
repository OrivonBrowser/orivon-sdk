// What the specs of the plugin system share: the committed example plugin installed into a project, and a plugin written from
// one line of source.
import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { writeFiles } from './bundle-fixtures.ts'
import { FIXTURES } from './support.ts'

export const EXAMPLE = 'orivon-plugin-example'

/** The example plugin in the `node_modules` of the project at `dir`. */
export function installExample (dir: string): string {
  cpSync(`${FIXTURES}plugin-example`, join(dir, 'node_modules', EXAMPLE), { recursive: true })
  return dir
}

/** A plugin `name` in `node_modules` of `dir` whose module is `code`, or whose `orivon.plugin` is `written`. */
export function installPlugin (dir: string, name: string, code: string, { version = '1.0.0', written = './plugin.js' } = {}): void {
  writeFiles(join(dir, 'node_modules', ...name.split('/')), {
    'package.json': JSON.stringify({ name, version, type: 'module', orivon: { plugin: written } }),
    'plugin.js': code
  })
}

/** The source of a plugin whose `setup` is `body`, a function body that returns its answer. */
export const setupCode = (body: string): string => `export default { api: 1, setup (app) { ${body} } }\n`

/** package.json that lists `names`, each in the list given. */
export const packageWith = (lists: Readonly<Record<string, readonly string[]>>): string =>
  `${JSON.stringify({ name: 'app', version: '1.0.0', ...Object.fromEntries(Object.entries(lists).map(([list, names]) => [list, Object.fromEntries(names.map((name) => [name, '*']))])) })}\n`
