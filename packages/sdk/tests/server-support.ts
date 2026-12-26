// What the specs of a server project share: a project whose `start` runs a server under Bare, and a plugin of one file that
// stands in for the one that runs it.
import { join } from 'node:path'
import { writeFiles } from './bundle-fixtures.ts'
import { temporary } from './bundle-support.ts'
import { installPlugin, setupCode } from './plugins-support.ts'

export const RUNNER = 'orivon-bare-wasm'

export const SERVER = [
  "import { createServer } from 'node:http'",
  "import { readFileSync } from 'node:fs'",
  "import { join } from 'node:path'",
  "import { send } from '../src/assets.js'",
  'createServer(send).listen(8123)'
].join('\n')

export const ASSETS = [
  "import { readFileSync } from 'node:fs'",
  "import { join } from 'node:path'",
  "export function send (name) {",
  "  return readFileSync(new URL('../web/assets/' + name, import.meta.url)) ?? readFileSync(join('web', 'assets', name))",
  '}'
].join('\n')

export const PACKAGE = { name: 'notes', version: '1.2.0', type: 'module', scripts: { start: './node_modules/.bin/bare bin/server.js' } }

/** The files of such a project; `more` adds to them or replaces one. */
export function serverProject (more: Readonly<Record<string, string | Buffer>> = {}): string {
  return writeFiles(temporary(), {
    'package.json': JSON.stringify(PACKAGE),
    'README.md': '# Notes\n\nOpen http://127.0.0.1:8123/ in a browser.\n',
    'bin/server.js': SERVER,
    'src/assets.js': ASSETS,
    'web/assets/engine.wasm': Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]),
    'web/assets/engine.wasm.br': 'br',
    'web/assets/page.html': '<p onclick="go()">kept as written</p>\n',
    ...more
  })
}

/** The project's `package.json` naming the plugin, and the plugin installed: it answers `bare` with a module of one line. */
export function withRunner (dir: string): string {
  writeFiles(dir, { 'package.json': JSON.stringify({ ...PACKAGE, devDependencies: { [RUNNER]: '1.0.0' } }) })
  installPlugin(dir, RUNNER, `import { fileURLToPath } from 'node:url'\n${setupCode("return app.server?.with === 'bare' ? { servers: { bare: fileURLToPath(new URL('./start.js', import.meta.url)) }, manifest: { crossOriginIsolated: true } } : {}")}`)
  writeFiles(join(dir, 'node_modules', RUNNER), {
    'start.js': "import { spawn } from 'child_process'\nexport default function start (options) {\n  const child = spawn('stand-in-program', [options.run])\n  return { onOutput () {}, onExit () {}, stop () { child.kill() } }\n}\n"
  })
  return dir
}

export const projectFile = (more: Record<string, unknown> = {}): string =>
  JSON.stringify({ server: { run: 'bin/server.js', with: 'bare', port: 8123, files: ['web/assets'] }, ...more })
