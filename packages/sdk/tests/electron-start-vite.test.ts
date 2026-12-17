// `start` for an Electron app whose page Vite serves (`electron.start` runs Vite's own dev server), with the real shim and the Vite
// this repository's own tools install, linked into the toy app: the page Vite answers is held behind the boot through the proxy, and
// an edit of a component of the page reaches it through the proxy by Vite's own hot reload, with nothing of the app bundled again.
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { HELD_TYPE } from '../src/electron/page-hold.ts'
import * as words from '../src/words.ts'
import { ask, page } from './dev-proxy-support.ts'
import { bootOf, configOf, startDevToy } from './electron-dev-support.ts'
import { SHIM_BOOTS, TOY } from './electron-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const VITE = join(REPO_ROOT, 'node_modules/vite')
const VITE_APP = {
  'orivon.json': JSON.stringify({ name: 'Toy notes', electron: { main: 'main.js', preload: 'preload.js', page: 'dist/index.html', build: 'vite build', start: 'node node_modules/vite/bin/vite.js --port 0 --host 127.0.0.1 --strictPort --clearScreen false' } }),
  'index.html': '<!doctype html>\n<html>\n<head>\n  <meta charset="utf-8">\n  <title>Toy notes</title>\n</head>\n<body>\n  <p id="note"></p>\n  <script type="module" src="/src/page.js"></script>\n</body>\n</html>\n',
  'src/page.js': "import { note } from './note.js'\ndocument.getElementById('note').textContent = note\n",
  'src/note.js': "export const note = 'first note'\n"
}

describe.skipIf(!SHIM_BOOTS || !existsSync(join(VITE, 'bin/vite.js')))('start for an Electron app whose page Vite serves', () => {
  it('holds the page Vite answers behind the boot, and an edit of a component reaches the page through the proxy by Vite\'s own hot reload', async () => {
    const linked = (dir: string): void => {
      mkdirSync(join(dir, 'node_modules'), { recursive: true })
      symlinkSync(VITE, join(dir, 'node_modules/vite'), 'junction')
    }
    const { run, dir, port } = await startDevToy(VITE_APP, linked)
    const held = (await page(port, '/')).text()
    expect(held).toMatch(new RegExp(`<script type="${HELD_TYPE}" data-orivon-type="module" src="/@vite/client"></script>`))
    expect(held).toMatch(new RegExp(`<script type="${HELD_TYPE}" data-orivon-type="module" src="/src/page.js"></script>`))
    const boot = bootOf(held)
    expect(held.indexOf(boot)).toBeLessThan(held.indexOf('/@vite/client'))
    expect(configOf((await ask(port, `/${boot}`)).text())).toMatchObject({ dev: true, pages: [{ path: 'index.html', hidden: false }] })
    expect((await ask(port, '/src/note.js')).text()).toContain('first note')

    const socket = new WebSocket(`ws://127.0.0.1:${String(port)}/`, 'vite-hmr')
    const messages: string[] = []
    socket.addEventListener('message', (event) => { messages.push(String(event.data)) })
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => { resolve() })
      socket.addEventListener('error', () => { reject(new Error('the hot reload socket did not open through the proxy')) })
    })
    try {
      const said = run.out.length
      writeFileSync(join(dir, 'src/note.js'), "export const note = 'second note'\n")
      for (let waited = 0; !messages.some((message) => /"type":"(?:update|full-reload)"/.test(message)); waited += 25) {
        if (waited >= 30_000) throw new Error(`no update from Vite through the proxy: ${messages.join(' | ')}`)
        await new Promise<void>((resolve) => { setTimeout(resolve, 25) })
      }
      expect((await ask(port, '/src/note.js')).text()).toContain('second note')
      expect(run.out.slice(said).filter((line) => line === words.electronStartChanged), 'an edit of the page is Vite\'s alone').toEqual([])
      expect(readFileSync(join(dir, 'main.js'), 'utf8')).toBe(readFileSync(join(TOY, 'main.js'), 'utf8'))
      expect(existsSync(join(dir, 'dist')), 'electron.build is not run: the page is the dev server\'s').toBe(false)
    } finally {
      socket.close()
    }
  })
})
