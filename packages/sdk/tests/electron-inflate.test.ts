// The files an app keeps compressed and inflates as its own scheme handler answers them. In a tab the page fetches each file
// itself, so the build writes the inflated bytes where the page asks: under the compressed file's own name, which is the address
// the handler was asked. A file with its plain twin already there is left alone, and so is every compressed file of an app whose
// main process inflates nothing.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { assemblePort } from '../src/electron/assemble.ts'
import { inflatePages } from '../src/electron/inflate.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { bootShim, copied, filesIn, recordingBundler } from './electron-support.ts'
import { folder, projectOf } from './own-bundler-support.ts'

const HANDLER = [
  "const { app, protocol } = require('electron')",
  "const { readFile } = require('node:fs/promises')",
  "const { promisify } = require('node:util')",
  "const brotliDecompressAsync = promisify(require('node:zlib').brotliDecompress)",
  "app.whenReady().then(() => {",
  "  protocol.handle('app', async (request) => {",
  "    const contents = await readFile(new URL(request.url).pathname)",
  "    return new Response(request.url.endsWith('.br') ? await brotliDecompressAsync(contents) : contents)",
  '  })',
  '})',
  ''
].join('\n')

const ENGLISH = JSON.stringify({ hello: 'Hello', bye: 'Goodbye' })
const FRENCH = JSON.stringify({ hello: 'Bonjour' })
const NOTES = 'kept as text\n'
const BROKEN = Buffer.from('these bytes were never compressed')

const files = (main: string): Record<string, string | Buffer> => ({
  'package.json': JSON.stringify({ name: 'locales-app', version: '1.0.0', main: 'main.js' }),
  'orivon.json': JSON.stringify({ capabilities: {}, detectPermissions: false, electron: { main: 'main.js', page: 'site/index.html' } }),
  'main.js': main,
  'site/index.html': '<!doctype html>\n<title>App</title>\n<script src="app.js"></script>\n',
  'site/app.js': "fetch('locales/en.json.br').then((response) => response.json())\n",
  'site/locales/en.json.br': brotliCompressSync(Buffer.from(ENGLISH)),
  'site/locales/fr.json.br': brotliCompressSync(Buffer.from(FRENCH)),
  'site/locales/fr.json': FRENCH,
  'site/data/notes.txt.gz': gzipSync(Buffer.from(NOTES)),
  'site/data/broken.bin.br': BROKEN
})

const PAGE_FILES = ['index.html', 'app.js', 'locales/en.json.br', 'locales/fr.json.br', 'locales/fr.json', 'data/notes.txt.gz', 'data/broken.bin.br']
const rawOf = (project: Project): string => copied(join(project.dir, 'site'), folder(), PAGE_FILES)
const bytes = (dir: string, file: string): Buffer => readFileSync(join(dir, file))

describe('the compressed files of an app whose main process inflates them in its scheme handler', () => {
  it('are written inflated under their own names, where no plain twin was there', () => {
    const project = projectOf(files(HANDLER))
    const rawDir = rawOf(project)
    const findings = inflatePages({ project, folder: 'site', rawDir, inputs: [join(project.dir, 'main.js')] })
    expect(bytes(rawDir, 'locales/en.json.br').toString(), 'what the page fetches by the name it asked the handler for').toBe(ENGLISH)
    expect(bytes(rawDir, 'data/notes.txt.gz').toString()).toBe(NOTES)
    expect(filesIn(rawDir), 'no file is added: the page asks for the names it has').toEqual([...PAGE_FILES].sort())
    expect(bytes(rawDir, 'locales/fr.json.br'), 'a file with its plain twin beside it is left as it is').toEqual(brotliCompressSync(Buffer.from(FRENCH)))
    expect(bytes(rawDir, 'data/broken.bin.br')).toEqual(BROKEN)
    expect(findings).toEqual([
      { level: 'hint', file: 'site/data/notes.txt.gz', what: words.electronInflated(2) },
      { level: 'warning', file: 'site/data/broken.bin.br', what: words.electronNotInflated(1) }
    ])
    expect(words.electronInflated(2)).toContain('2 files')
  })

  it("leave the app's own folder as its build wrote it, and a second run writes nothing new", () => {
    const project = projectOf(files(HANDLER))
    const before = filesIn(project.dir)
    const rawDir = rawOf(project)
    const input = { project, folder: 'site', rawDir, inputs: [join(project.dir, 'main.js')] }
    const first = inflatePages(input)
    const written = new Map(filesIn(rawDir).map((file) => [file, bytes(rawDir, file)]))
    expect(inflatePages(input)).toEqual(first)
    expect(new Map(filesIn(rawDir).map((file) => [file, bytes(rawDir, file)]))).toEqual(written)
    expect(filesIn(project.dir)).toEqual(before)
    expect(bytes(project.dir, 'site/locales/en.json.br')).toEqual(brotliCompressSync(Buffer.from(ENGLISH)))
  })

  it('are inflated by the Electron stage of a build, which says so in one line with the count', async () => {
    const project = projectOf(files(HANDLER))
    const rawDir = rawOf(project)
    const made = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim: bootShim() })
    expect(made.problems.filter((finding) => finding.level === 'hint')).toEqual([{ level: 'hint', file: 'site/data/notes.txt.gz', what: words.electronInflated(2) }])
    expect(bytes(rawDir, 'locales/en.json.br').toString()).toBe(ENGLISH)
    expect(made.boot).toBeDefined()
  })
})

describe('the compressed files of any other app', () => {
  it('are left as they are: a main process that inflates nothing in a scheme handler leaves the page to read them', async () => {
    for (const main of ["require('electron').protocol.handle('app', () => new Response('x'))\n", "require('node:zlib').gunzipSync(Buffer.alloc(0))\n", '\n']) {
      const project = projectOf(files(main))
      const rawDir = rawOf(project)
      expect(inflatePages({ project, folder: 'site', rawDir, inputs: [join(project.dir, 'main.js')] })).toEqual([])
      expect(filesIn(rawDir)).toEqual([...PAGE_FILES].sort())
      expect(bytes(rawDir, 'locales/en.json.br')).toEqual(brotliCompressSync(Buffer.from(ENGLISH)))
    }
  })

  it('are not read for a handler in a package of node_modules', () => {
    const project = projectOf({ ...files("require('serves-files')\n"), 'node_modules/serves-files/index.js': HANDLER })
    const rawDir = rawOf(project)
    expect(inflatePages({ project, folder: 'site', rawDir, inputs: [join(project.dir, 'main.js'), join(project.dir, 'node_modules/serves-files/index.js')] })).toEqual([])
    expect(bytes(rawDir, 'locales/en.json.br')).toEqual(brotliCompressSync(Buffer.from(ENGLISH)))
  })
})
