// What the specs of the imports a bare bundle does not take share: a small Electron app, and its main process run by Node as the
// ES module or script it is, over a stand-in for the tab's runtime and a `fetch` that reads the files beside it.
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect } from 'vitest'
import type { Bundled } from './electron-parts-support.ts'
import { folder, projectOf } from './own-bundler-support.ts'

export const app = (main: string, more: Readonly<Record<string, string>> = {}): Record<string, string> => ({
  'package.json': JSON.stringify({ name: 'imports-app', version: '1.0.0', main: 'main.js' }),
  'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html' } }),
  'index.html': '<!doctype html>\n<title>App</title>\n',
  'main.js': main,
  ...more
})

export function projectWith (files: Record<string, string>, binary: Readonly<Record<string, Buffer>> = {}): ReturnType<typeof projectOf> {
  const project = projectOf(files)
  for (const [path, bytes] of Object.entries(binary)) {
    mkdirSync(dirname(join(project.dir, path)), { recursive: true })
    writeFileSync(join(project.dir, path), bytes)
  }
  return project
}

/** The main process of `made` run by Node, and what it left in `globalThis.__result`. */
export function run (made: Bundled): unknown {
  const runner = join(folder(), 'run.mjs')
  writeFileSync(runner, [
    "import { readFileSync, copyFileSync, writeFileSync } from 'node:fs'",
    "import { pathToFileURL } from 'node:url'",
    'globalThis.fetch = async (url) => new Response(readFileSync(url))',
    "globalThis.__orivonElectron = { env: { config: { appPath: '/app', mainDirname: '/app' } }, runtime: { require: () => ({}), process: () => ({ env: {}, versions: {} }) } }",
    'await import(pathToFileURL(process.argv[2]).href)',
    'for (let at = 0; at < 100 && globalThis.__result === undefined; at++) await new Promise((done) => setTimeout(done, 10))',
    'process.stdout.write(JSON.stringify(globalThis.__result))'
  ].join('\n'))
  writeFileSync(join(made.outDir, 'orivon-electron/package.json'), JSON.stringify({ type: made.parts?.main.format === 'esm' ? 'module' : 'commonjs' }))
  const ran = spawnSync(process.execPath, [runner, join(made.outDir, made.parts?.main.url ?? 'no part')], { encoding: 'utf8' })
  expect(ran.stderr).toBe('')
  return JSON.parse(ran.stdout)
}
