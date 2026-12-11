// What an Electron app's folder holds of its desktop side, which the site leaves out when the site is that folder: the main
// process, the preload and each process, the project's own files they import, and the file `package.json` starts the app from;
// each but one that a page names, imports or mentions. A file `files` lists is packed and stays a file of the site as well. A
// script of a page that a bundle holds is left out by the same rule, so the site does not ship it beside its bundle.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pagesOf } from '../src/adapters/static-pages.ts'
import { desktopFiles } from '../src/electron/desktop-files.ts'
import type { Project } from '../src/project.ts'
import { TOY, filesIn, toyProject, unhashed } from './electron-support.ts'
import { contextOf, folder, projectOf } from './own-bundler-support.ts'

/** The files a pass over the pages of `project` writes, from `site`, the folder of its first page, with the desktop side left out. */
async function siteOf (project: Project, site = ''): Promise<string[]> {
  const electron = project.settings.electron
  if (electron === undefined) throw new Error('the fixture is no Electron app')
  const out = folder()
  const pages = pagesOf(contextOf(project, 'build'), join(project.dir, site), out, {}, () => desktopFiles(project, electron))
  const passed = await pages.pass()
  await pages.close()
  expect(passed.findings).toEqual([])
  return filesIn(out)
}

const page = (head: string, body = ''): string => `<!doctype html>\n<html>\n<head>\n<title>App</title>\n${head}</head>\n<body>\n${body}</body>\n</html>\n`

/** An app whose page is the project's own folder, with a process, packed files, a file its main process and its page share, and one a process imports and the page starts a Worker from. */
const SHARED = {
  'package.json': JSON.stringify({ name: 'shared-app', version: '1.0.0', main: 'main.js' }),
  'orivon.json': JSON.stringify({ electron: { main: 'main.js', preload: 'preload.js', page: 'index.html', processes: ['./jobs/worker.js'], files: ['notes/'] } }),
  'main.js': "const { app } = require('electron')\nconst menu = require('./lib/menu.js')\nconst { label } = require('./lib/shared')\napp.whenReady().then(() => menu(label))\n",
  'preload.js': "const { contextBridge } = require('electron')\ncontextBridge.exposeInMainWorld('app', {})\n",
  'jobs/worker.js': "const work = require('../lib/work.js')\nprocess.parentPort.on('message', (event) => work(event.data))\n",
  'lib/menu.js': 'module.exports = (label) => label\n',
  'lib/work.js': 'module.exports = (data) => data\n',
  'lib/shared.js': "export const label = 'shared'\n",
  'module.js': "import { label } from './lib/shared.js'\nwindow.listAt = new URL('notes/list.json', location.href)\nwindow.job = new Worker('lib/work.js')\ndocument.title = label\n",
  'style.css': 'body { background: url(notes/back.png) }\n',
  'notes/a.txt': 'read by main\n',
  'notes/icon.png': 'png\n',
  'notes/back.png': 'png\n',
  'notes/list.json': '[]\n',
  'index.html': page('<link rel="stylesheet" href="style.css">\n<link rel="icon" href="notes/icon.png">\n<script type="module" src="module.js"></script>\n')
}

describe('the desktop side of an Electron app', () => {
  it('is what main, the preload and each process name, with the files of the project\'s own they import, and no file `files` lists', () => {
    const project = projectOf(SHARED)
    const electron = project.settings.electron
    if (electron === undefined) throw new Error('the fixture is no Electron app')
    const desktop = desktopFiles(project, electron)
    const side = Object.keys(SHARED).filter((file) => desktop(join(project.dir, file))).sort()
    expect(side).toEqual(['jobs/worker.js', 'lib/menu.js', 'lib/shared.js', 'lib/work.js', 'main.js', 'preload.js'])
  })

  it('is left out of the site of an app whose page is at the project\'s root: the toy ships its page and its two scripts', async () => {
    const project = toyProject()
    expect(await siteOf(project)).toEqual(['classic.js', 'index.html', 'module.js'])
    expect(filesIn(project.dir).filter((file) => !file.startsWith('.orivon/')), 'the project holds what it held').toEqual(filesIn(TOY))
  })

  it('stays where a page names it, a script the site ships imports it, or a page, style sheet or script of the site writes its path', async () => {
    expect(await siteOf(projectOf(SHARED))).toEqual(['index.html', 'lib/shared.js', 'lib/work.js', 'module.js', 'notes/a.txt', 'notes/back.png', 'notes/icon.png', 'notes/list.json', 'style.css'])
  })

  it('takes in the built file package.json starts the app from, when the site is the folder the app\'s build writes', async () => {
    const project = projectOf({
      'package.json': JSON.stringify({ name: 'built-app', version: '1.0.0', main: './dist/main' }),
      'orivon.json': JSON.stringify({ electron: { main: 'src/main.js', page: 'dist/index.html' } }),
      'src/main.js': "require('electron')\n",
      'dist/main.js': "require('./chunk.js')\n",
      'dist/chunk.js': 'module.exports = 1\n',
      'dist/renderer.js': "document.title = 'built'\n",
      'dist/index.html': page('<script src="renderer.js"></script>\n')
    })
    expect(await siteOf(project, 'dist')).toEqual(['index.html', 'renderer.js'])
    expect(readFileSync(join(project.dir, 'dist/main.js'), 'utf8'), 'the folder the build wrote is only read').toBe("require('./chunk.js')\n")
  })

  it('keeps every page the app lists and every file `files` lists, the whole folder too', async () => {
    const project = projectOf({
      'package.json': JSON.stringify({ name: 'listed-app', version: '1.0.0' }),
      'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: ['index.html', 'about.html'], files: ['.'] } }),
      'main.js': "require('electron')\n",
      'index.html': page(''),
      'about.html': page(''),
      'readme.txt': 'kept for main\n'
    })
    expect(await siteOf(project)).toEqual(['about.html', 'index.html', 'readme.txt'])
  })
})

describe('a script of an Electron app\'s page that a bundle holds', () => {
  /** An app whose page's script loads a Node module, so the SDK bundles it with the file of its own it requires; `extra` over it. */
  const bundled = (extra: Readonly<Record<string, string>> = {}): Project => projectOf({
    'package.json': JSON.stringify({ name: 'bundled-app', version: '1.0.0', main: 'main.js' }),
    'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html' } }),
    'main.js': "require('electron')\n",
    'renderer.js': "const os = require('node:os')\nconst { greet } = require('./lib/greet.js')\ndocument.title = greet(os.platform())\n",
    'lib/greet.js': 'exports.greet = (name) => `hello ${name}`\n',
    'index.html': page('<script src="renderer.js"></script>\n'),
    ...extra
  })

  it('is not shipped beside its bundle, nor is a file of its own it imports, where no page names them', async () => {
    expect((await siteOf(bundled())).map(unhashed)).toEqual(['index.html', 'renderer.<hash>.js'])
  })

  it('stays where a page names it, or a page, style sheet or script of the site writes its path, as the app may build an address from it', async () => {
    const site = await siteOf(bundled({ 'index.html': page('<link rel="preload" as="script" href="lib/greet.js">\n<script src="renderer.js"></script>\n'), 'paths.json': '["renderer.js"]\n' }))
    expect(site.map(unhashed)).toEqual(['index.html', 'lib/greet.js', 'paths.json', 'renderer.<hash>.js', 'renderer.js'])
  })
})
