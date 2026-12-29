// `init` in an Electron app with flags on the command line. The `electron` block is read from the app's own files, so a flag
// that chooses the template of a new project or answers a question init asks of a site is refused by name, before anything is
// written; `--yes`, which takes the answer of a question init would ask, is taken, as init asks nothing here; `--dry-run` goes
// with `--desktop`, as in any folder. `start --no-run` in an Electron app says how such an app is started.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import * as words from '../src/words.ts'
import { writeFolder } from './docs-pages-support.ts'
import { INVITE_LINE } from './init-invite-support.ts'

const APP = {
  'package.json': JSON.stringify({ name: 'app', version: '1.0.0', main: 'main.js', devDependencies: { electron: '43.4.0' } }),
  'main.js': "const { app, BrowserWindow } = require('electron')\napp.whenReady().then(() => new BrowserWindow().loadFile('index.html'))\n",
  'index.html': '<!doctype html>\n<title>App</title>\n'
}

async function cli (cwd: string, argv: string[]): Promise<{ code: number, out: string[], err: string[] }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { cwd, env: { PATH: '/nonexistent' }, out: (line) => out.push(line), err: (line) => err.push(line) }
  return { code: await main(argv, io), out, err }
}

describe('init in an Electron app, with a flag', () => {
  it('refuses --framework and --lang by name, as in any folder that holds a project, and writes nothing', async () => {
    for (const [flag, value] of [['framework', 'react'], ['lang', 'ts']] as const) {
      const root = writeFolder(APP)
      const ran = await cli(root, ['init', `--${flag}`, value])
      expect(ran, flag).toMatchObject({ code: 2, out: [], err: [words.usageError(words.initChoiceNotNew(flag, words.initElectronApp))] })
      expect(existsSync(join(root, 'orivon.json')), flag).toBe(false)
    }
  })

  it('refuses each flag that answers a question init asks of a site by name, and writes nothing', async () => {
    for (const [flag, value] of [['build', 'npm run build'], ['output', 'dist'], ['dev', 'npm run dev'], ['dev-url', 'http://127.0.0.1:5173']] as const) {
      const root = writeFolder(APP)
      const ran = await cli(root, ['init', `--${flag}`, value])
      expect(ran, flag).toMatchObject({ code: 2, out: [], err: [words.usageError(words.initElectronFlag(flag))] })
      expect(existsSync(join(root, 'orivon.json')), flag).toBe(false)
    }
  })

  it('takes --yes, and refuses --dry-run without --desktop as it does in any folder', async () => {
    const root = writeFolder(APP)
    expect(await cli(root, ['init', '--dry-run'])).toMatchObject({ code: 2, err: [words.usageError(words.initDryRunAlone)] })
    const ran = await cli(root, ['init', '--yes'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out.slice(-2)).toEqual([words.electronWrote(['orivon.json']), INVITE_LINE])
  })
})

describe('start --no-run in an Electron app', () => {
  it('says the app is started from its electron block, not through a framework', async () => {
    const root = writeFolder({ ...APP, 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html' } }) })
    const ran = await cli(root, ['start', '--no-run'])
    expect(ran).toMatchObject({ code: 2, err: [words.usageError(words.startFlagNotHere('--no-run', 'electron'))] })
    expect(ran.err[0]).toContain('electron block')
    expect(ran.err[0]).not.toContain('framework')
  })
})
