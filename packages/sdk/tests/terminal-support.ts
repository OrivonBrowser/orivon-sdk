// What the specs of a terminal project share: a command run with Bare as Pear's templates write one, and a plugin of one file that
// stands in for the one that gives it a terminal.
import { join } from 'node:path'
import { writeFiles } from './bundle-fixtures.ts'
import { temporary } from './bundle-support.ts'
import { installPlugin, setupCode } from './plugins-support.ts'

const RUNNER = 'orivon-bare-wasm'
export const PACKAGE = { name: 'notes-cli', version: '1.2.0', bin: 'bin.mjs', scripts: { start: 'bare bin.mjs --no-updates' }, devDependencies: { 'bare-runtime': '^1.38.0' } }

export const FILES = {
  'bin.mjs': "import { command } from 'paparam'\nimport pkg from './package.json'\nimport App from './app.js'\nnew App()\n",
  'app.js': "const PearRuntime = require('pear-runtime')\nmodule.exports = class { open () { PearRuntime.run(require.resolve('./workers/main.js')) } }\n",
  'workers/main.js': "const Hyperswarm = require('hyperswarm')\nnew Hyperswarm().join(key, { client: true, server: false })\n"
}

export const packageOf = (more: object): string => JSON.stringify({ ...PACKAGE, ...more })

/** The files of such a project; `more` adds to them or replaces one. */
export const terminalProject = (more: Readonly<Record<string, string | Buffer>> = {}): string =>
  writeFiles(temporary(), { 'package.json': packageOf({}), 'README.md': '# Notes\n', ...FILES, ...more })

/** The project's `package.json` naming the plugin, and the plugin installed: it answers `bare` with a module of one line. */
export function withTerminal (dir: string, answer = 'terminals'): string {
  writeFiles(dir, { 'package.json': packageOf({ devDependencies: { [RUNNER]: '1.0.0' } }) })
  installPlugin(dir, RUNNER, `import { fileURLToPath } from 'node:url'\n${setupCode(`return app.terminal?.with === 'bare' ? { ${answer}: { bare: fileURLToPath(new URL('./start.js', import.meta.url)) }, manifest: { crossOriginIsolated: true } } : {}`)}`)
  writeFiles(join(dir, 'node_modules', RUNNER), {
    'start.js': "import { spawn } from 'child_process'\nexport default function start (options) {\n  const child = spawn('stand-in-program', [options.run], { terminal: options.terminal })\n  return { onOutput () {}, onExit () {}, write () {}, resize () {}, pause () {}, resume () {}, stop () { child.kill() } }\n}\n"
  })
  return dir
}

export const terminalFile = (more: Record<string, unknown> = {}, block: Record<string, unknown> = {}): string =>
  JSON.stringify({ terminal: { run: 'bin.mjs', with: 'bare', kind: 'command', args: ['--no-updates'], ...block }, ...more })
