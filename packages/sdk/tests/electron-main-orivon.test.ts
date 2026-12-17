// `import { isOrivon } from 'orivon-sdk'` in an app's main process, as the Porting page writes it. The main file of a toy app asks
// `isOrivon()` as it starts and keeps the answer on the global object, and is run three ways: its source as the desktop app runs it
// (Node, which has no `orivon`), the script `build` writes for it run by Node the same way, and that script run in the page the shim's
// own boot opens, where Orivon gives the tab its `orivon`. The answer must be `false` in the first two and `true` in the third.
// The page is the DOM the shim tests its boot in, and the spec stands in for the tab (`electron-held-support.ts`).
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { run } from './bundle-support.ts'
import { HELD_PAGE, runPage, unable } from './electron-held-support.ts'
import type { Held, OpenPage } from './electron-held-support.ts'
import { bootConfig, filesIn, named } from './electron-support.ts'
import { SHIM, folder } from './own-bundler-support.ts'
import { writeFiles } from './bundle-fixtures.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

/** The main file, and the `type` of the package it is in: a file that imports is a module of a package that says so, one that requires is not. */
const FORMS: Readonly<Record<string, { main: string, type: 'module' | 'commonjs' }>> = {
  'an import': { main: "import { isOrivon } from 'orivon-sdk'\n\nglobalThis.mainIsOrivon = isOrivon()\n", type: 'module' },
  'a require': { main: "const { isOrivon } = require('orivon-sdk')\n\nglobalThis.mainIsOrivon = isOrivon()\n", type: 'commonjs' }
}

/** A project of an Electron app whose main file is `main`, with `orivon-sdk` installed as `npm install` leaves it: a link in `node_modules` to the package. */
function appOf (main: string, type: 'module' | 'commonjs'): string {
  const dir = writeFiles(folder(), {
    'package.json': JSON.stringify({ name: 'main-answers', version: '1.0.0', type, main: 'main.js' }),
    'orivon.json': JSON.stringify({ name: 'Main answers', electron: { main: 'main.js', page: 'index.html' } }),
    'index.html': '<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><title>Main answers</title></head>\n<body><p>ready</p></body>\n</html>\n',
    'main.js': main
  })
  mkdirSync(join(dir, 'node_modules'), { recursive: true })
  symlinkSync(join(REPO_ROOT, 'packages/orivon-sdk'), join(dir, 'node_modules/orivon-sdk'), 'dir')
  return dir
}

describe.each(Object.entries(FORMS))('a main process that asks isOrivon() with %s', (_form, { main, type }) => {
  const opened: Held[] = []
  afterEach(async () => {
    for (const held of opened.splice(0)) await held.close()
  })

  it('answers false when Node runs its source, as the desktop app does', () => {
    const dir = appOf(main, type)
    const answer = spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./main.js')\nprocess.stdout.write(String(globalThis.mainIsOrivon))"], { cwd: dir, encoding: 'utf8' })
    expect(answer.stderr).toBe('')
    expect(answer.stdout).toBe('false')
  })

  it('answers false when Node runs the script build writes, and true in the page the shim\'s boot opens, where the tab has orivon', async (context) => {
    const why = unable()
    if (why !== undefined) context.skip(`${why}: set ORIVON_SHIM_ROOT to a checkout of the shim with its packages installed`)
    const { openPage } = await import(pathToFileURL(HELD_PAGE).href) as { openPage: OpenPage }

    const dir = appOf(main, type)
    const built = await run(dir, { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }, 'build')
    expect(built.err).toEqual([])
    expect(built.code, built.out.join('\n')).toBe(0)
    const out = join(dir, 'dist-orivon')
    const read = (file: string): string => readFileSync(join(out, file), 'utf8')
    const config = bootConfig(out)
    const script = read(config.main.url)
    expect(script, 'the package is in the script, not left to be loaded').not.toContain("require('orivon-sdk')")

    // Node, with the global object a script of the desktop's main process has: no `orivon`.
    const desktop: { mainIsOrivon?: boolean } = {}
    runInNewContext(script, desktop)
    expect(desktop.mainIsOrivon).toBe(false)

    const boot = named(out, 'orivon-electron/boot.<hash>.js')
    const files = Object.fromEntries(filesIn(out).filter((file) => file.endsWith('.js')).map((file) => [file, read(file)]))
    const held = await runPage(openPage, opened, { html: read('index.html'), files, boot: read(boot), manifest: JSON.parse(read('.well-known/orivon.json')), runtime: config.runtime }, (page) => page.view.mainIsOrivon !== undefined)
    expect(held.view.mainIsOrivon).toBe(true)
    expect(typeof (held.global.orivon as { version?: unknown }).version, 'the tab gave the page its orivon').toBe('number')
  })
})
