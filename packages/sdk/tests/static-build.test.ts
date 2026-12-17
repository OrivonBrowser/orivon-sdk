// The static adapter's `build`: a folder of pages copied into the project's state folder, with each script that loads a Node
// module, `electron` or calls `require()` bundled beside it and its tag pointed at the bundle, and every other byte as written.
import { readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { staticAdapter } from '../src/adapters/static.ts'
import { pagesFolder } from '../src/adapters/static-pages.ts'
import { scriptScan } from '../src/adapters/static-scan.ts'
import * as words from '../src/words.ts'
import { PAGES, contextOf, projectOf, read } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

/** Every file below `dir`, from it with `/` between folders, sorted. */
const filesIn = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1).split(sep).join('/')).sort()
const unhashed = (path: string): string => path.replace(/\.[0-9a-f]{8}\.js$/, '.<hash>.js')

describe('the static adapter builds', () => {
  it('a folder of pages: the scripts that load a Node module or call require bundled beside them, the tags pointed at the bundles, and every other file copied but the scripts a bundle holds', async () => {
    const project = projectOf(PAGES)
    const lines: string[] = []
    const { rawDir } = await staticAdapter.build(contextOf(project, 'build', lines))
    expect(rawDir).toBe(join(project.stateDir, 'raw'))
    expect(lines).toEqual([])
    const files = filesIn(rawDir)
    expect(files.map(unhashed)).toEqual([
      '.well-known/security.txt', 'about/index.html', 'index.html', 'index.script1.<hash>.js', 'js/app.<hash>.js', 'js/mod.<hash>.js', 'js/plain.js', 'js/umd.js', 'style.css'
    ])
    const named = (pattern: string): string => files.find((file) => unhashed(file) === pattern) ?? 'none'

    const page = read(rawDir, 'index.html').split('\n')
    const written = PAGES['index.html'].split('\n')
    expect(page[7]).toBe(`<script src="${named('js/app.<hash>.js')}" defer></script>`)
    expect(page[11]).toBe(`<script src="${named('index.script1.<hash>.js')}" type="module"></script>`)
    expect([...page.slice(0, 7), ...page.slice(8, 11)], 'the lines above the scripts that were bundled, a script that asks for require first among them').toEqual([...written.slice(0, 7), ...written.slice(8, 11)])
    expect(page.slice(12), 'the lines below, a script that loads nothing among them').toEqual(written.slice(16))
    expect(read(rawDir, 'about/index.html')).toBe(PAGES['about/index.html'].replace('../js/mod.mjs?v=2', `../${named('js/mod.<hash>.js')}?v=2`))

    const module = read(rawDir, named('index.script1.<hash>.js'))
    expect(module, 'minified, and the shim\'s notice kept').toContain('@orivon/shim, MIT License')
    expect(module).not.toContain('// lib/label.js')
    expect(module).toContain('/notes.txt')
    expect(module).toContain('Notes: ')
    expect(read(rawDir, named('js/app.<hash>.js')).startsWith('(()=>{')).toBe(true)
    expect(read(rawDir, named('js/mod.<hash>.js'))).toContain('.hostname()')
    for (const file of ['js/plain.js', 'js/umd.js', 'style.css']) expect(read(rawDir, file), file).toBe(PAGES[file as keyof typeof PAGES])
    for (const file of files) expect(read(rawDir, file).includes('orivon-start'), `${file} has nothing of the reload script`).toBe(false)

    const first = new Map(files.map((file) => [file, readFileSync(join(rawDir, file))]))
    const again = await staticAdapter.build(contextOf(project, 'build', lines))
    expect(filesIn(again.rawDir)).toEqual(files)
    for (const file of files) expect(readFileSync(join(rawDir, file)).equals(first.get(file) as Buffer), `${file} is the same bytes`).toBe(true)
  })

  it('a script a bundle holds when a page still names it or a script that is shipped imports it, and every file a bundle holds that is no script', async () => {
    const project = projectOf({
      'orivon.json': '{ "framework": "html" }\n',
      'index.html': '<!doctype html>\n<title>Home</title>\n<script type="module" src="./app.js"></script>\n',
      'about.html': '<!doctype html>\n<title>About</title>\n<link rel="modulepreload" href="./shared.js">\n<script type="module" src="./plain.js"></script>\n',
      'app.js': "import { join } from 'node:path'\nimport { label } from './ui.js'\nimport { shared } from './shared.js'\nimport data from './data.json' with { type: 'json' }\ndocument.title = label(join(shared, data.name))\n",
      'plain.js': "import { label } from './ui.js'\ndocument.title = label('about')\n",
      'ui.js': 'export const label = (text) => `Notes: ${text}`\n',
      'shared.js': "export const shared = 'shared'\n",
      'data.json': '{ "name": "notes" }\n'
    })
    const { rawDir } = await staticAdapter.build(contextOf(project, 'build'))
    expect(filesIn(rawDir).map(unhashed)).toEqual(['about.html', 'app.<hash>.js', 'data.json', 'index.html', 'plain.js', 'shared.js', 'ui.js'])
  })

  // A link to a file takes an administrator or Developer Mode on Windows.
  it.skipIf(process.platform === 'win32')('refuses a page whose script loads a Node module the shim has none for, by the page and the line, and one that links elsewhere', async () => {
    const project = projectOf({ 'orivon.json': '{ "name": "Notes" }\n', 'index.html': '<!doctype html>\n<title>Notes</title>\n<script>\n  require(\'node:cluster\').fork()\n</script>\n' })
    symlinkSync(join(project.dir, 'index.html'), join(project.dir, 'home.html'))
    const lines: string[] = []
    await expect(staticAdapter.build(contextOf(project, 'build', lines))).rejects.toThrow(words.staticNotBuilt(2))
    expect(lines).toEqual([
      `problem home.html: ${words.walkSymlink}`,
      'problem index.html:4: \'node:cluster\' is a Node builtin the Orivon shim has no module for'
    ])
  })

  it('reads the folder "site" names, and leaves a script written in a page whose <base> leads elsewhere as it is, with a warning', async () => {
    const page = '<!doctype html>\n<base href="/assets/">\n<script>\n  window.joined = require(\'node:path\').join(\'a\', \'b\')\n</script>\n'
    const project = projectOf({ 'orivon.json': '{ "site": "web" }\n', 'web/index.html': page, 'web/assets/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n', 'index.html': 'not the site\n' })
    const lines: string[] = []
    const { rawDir } = await staticAdapter.build(contextOf(project, 'build', lines))
    expect(filesIn(rawDir)).toEqual(['assets/logo.svg', 'index.html'])
    expect(read(rawDir, 'index.html')).toBe(page)
    expect(lines).toEqual([`warning web/index.html: ${words.staticInlineUnderBase(3)}`])
  })

  it('says which folders it looked in when none holds an index page', async () => {
    const project = projectOf({ 'orivon.json': '{ "name": "Notes" }\n', 'pages/index.html': '<!doctype html>\n' })
    const found = pagesFolder(project)
    expect(found).toEqual({ tried: ['.', ...('tried' in found ? found.tried.slice(1) : [])] })
    await expect(staticAdapter.build(contextOf(project, 'build'))).rejects.toThrow(words.staticNoPages('tried' in found ? found.tried : []))
    await expect(staticAdapter.start(contextOf(project, 'start'))).rejects.toThrow(words.staticNoPages('tried' in found ? found.tried : []))
  })
})

describe('the scripts the static adapter bundles', () => {
  const dir = projectOf({
    'orivon.json': '{}\n',
    'os.mjs': 'import os from \'node:os\'\nexport default os\n',
    'through.mjs': 'export { default } from \'./os.mjs\'\n',
    'plain.mjs': 'export const one = 1\n',
    'page-only.mjs': 'export const news = () => fetch(\'https://news.example.com/feed.json\')\nexport const lang = navigator.language\n'
  }).dir
  const scan = scriptScan(new Set(['buffer']))
  const page = join(dir, 'index.html')

  it('are those that load a Node module or electron, or call require for a file or a package', () => {
    expect(scan.needs('const { ipcRenderer } = require(\'electron\')', page, 'classic')).toBe(true)
    expect(scan.needs('const fs = window.require(\'fs\')', page, 'classic')).toBe(true)
    expect(scan.needs('const util = require(\'./util.js\')', page, 'classic')).toBe(true)
    expect(scan.needs('import { join } from \'node:path\'', page, 'module')).toBe(true)
    expect(scan.needs('import os from \'./through.mjs\'', page, 'module'), 'through the files it imports').toBe(true)
    expect(scan.needs('import os from \'./through\'', page, 'module'), 'an import with no extension').toBe(true)
    expect(scan.needs('import { Buffer } from \'buffer\'', join(dir, 'x.mjs'), 'module'), 'a package the project depends on is no Node module').toBe(false)
    expect(scriptScan(new Set()).needs('import { Buffer } from \'buffer\'', join(dir, 'x.mjs'), 'module')).toBe(true)
  })

  it('are not those that load nothing, load files a browser loads itself, or ask whether require is there first', () => {
    expect(scan.needs('document.title = \'require nothing\'', page, 'classic')).toBe(false)
    expect(scan.needs('import(\'./plain.mjs\').then(console.log)', page, 'classic')).toBe(false)
    expect(scan.needs('import { one } from \'./plain.mjs\'\nimport lit from \'lit\'', page, 'module')).toBe(false)
    expect(scan.needs('import x from \'./missing.mjs\'', page, 'module')).toBe(false)
    expect(scan.needs('if (typeof require === \'function\') require(\'fs\')', page, 'classic')).toBe(false)
    expect(scan.needs('var fs = typeof module !== \'undefined\' ? require(\'fs\') : null', page, 'classic')).toBe(false)
  })

  it('are not those whose only uses are the page\'s own functions, fetch, navigator and orivon, which need nothing of the runtime', () => {
    expect(scan.needs('export const news = () => fetch(\'https://news.example.com/feed.json\')\nexport const lang = navigator.language\n', page, 'module')).toBe(false)
    expect(scan.needs('export const standards = () => window.orivon.getStandards()\n', page, 'module')).toBe(false)
    expect(scan.needs('import { news } from \'./page-only.mjs\'\nnews()\n', page, 'module'), 'through the files it imports').toBe(false)
    expect(scan.needs('import os from \'node:os\'\nexport const host = () => fetch(os.hostname())\n', page, 'module'), 'a Node module beside them').toBe(true)
  })
})
