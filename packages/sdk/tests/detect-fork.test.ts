// A script a component starts with `child_process.fork` is read as the component's own code is, since the shim runs it in the
// page's origin with the permissions the page was given: what it uses is a permission of the site, and its row says which
// fork starts the script. A script the code gives as a path (`'/child.js'`, `'./child.js'`) is a file of the folder the
// site is served from (the public folder of a framework that has one, the folder of a site of plain pages), and one given as
// `new URL('./child.js', import.meta.url)` is the file beside the code that forks it. A script that is not one of these is a
// warning at the line of the fork, in the words of `warnForkScript`.
import { describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import * as words from '../src/words.ts'
import { projectOf } from './adapter-support.ts'
import { readSite, siteFiles } from './detect-site-support.ts'

const FORK = "import { fork } from 'node:child_process'\n"
const CHILD = "import fs from 'node:fs'\nfs.writeFileSync('out.txt', 'x')\n"
const FS_FROM_FORK = (line: number, file = 'main.js'): string => words.readsForked(words.READS_FS, file, line)

describe('a script given as a path', () => {
  it.each([
    ['a path that starts with a slash', `${FORK}fork('/child.js')\n`],
    ['a path that starts with a dot', `${FORK}fork('./child.js')\n`],
    ['a path with no start, and the arguments and options a fork takes', `${FORK}fork('child.js', ['--once'], { silent: true })\n`],
    ['a constant of the file', `${FORK}const SCRIPT = '/child.js'\nfork(SCRIPT)\n`],
    ['a path with a query and a hash, which the site leaves out of the file', `${FORK}fork('/child.js?v=2#top')\n`],
    ['a call through the module', "import * as cp from 'node:child_process'\ncp.fork('/child.js')\n"],
    ['a require', "const cp = require('child_process')\ncp.fork('/child.js')\n"]
  ])('%s: what the script uses is a permission, at the script\'s line, and the row names the fork', async (_form, main) => {
    const found = await readSite(main, { 'child.js': CHILD })
    expect(found.rows).toEqual(['fs  child.js:1'])
    expect(found.warnings).toEqual([])
    expect(found.detection.capabilities).toEqual({ fs: {} })
    expect(found.detection.rows[0]?.reads).toBe(FS_FROM_FORK(main.split('\n').findIndex((text) => text.includes('fork(')) + 1))
  })

  it('reads a path with escapes as the site serves it', async () => {
    const found = await readSite(`${FORK}fork('/my%20child.js')\n`, { 'my child.js': CHILD })
    expect(found.rows).toEqual(['fs  my child.js:1'])
  })

  it('follows what the script imports, from the script\'s own place', async () => {
    const store = "import net from 'node:net'\nnet.connect(6667, 'irc.libera.chat')\n"
    const found = await readSite(`${FORK}fork('/jobs/child.js')\n`, { 'jobs/child.js': "import './store.js'\n", 'jobs/store.js': store })
    expect(found.rows).toEqual(['net.tcp.connect irc.libera.chat:6667 jobs/store.js:2'])
    expect(found.detection.rows[0]?.reads).toBe(words.readsForked(words.READS_TCP_CONNECT, 'main.js', 2))
  })

  it('names the first fork when two start the one script', async () => {
    const found = await readSite(`${FORK}fork('/child.js')\nfork('/child.js')\n`, { 'child.js': CHILD })
    expect(found.rows).toEqual(['fs  child.js:1'])
    expect(found.detection.rows[0]?.reads).toBe(FS_FROM_FORK(2))
  })

  it('leaves a row as it is when the page itself asks for it: the page is the reason, not the fork', async () => {
    const found = await readSite(`${FORK}import fs from 'node:fs'\nfs.existsSync('a')\nfork('/child.js')\n`, { 'child.js': CHILD })
    expect(found.rows).toEqual(['fs  main.js:2'])
    expect(found.detection.rows[0]?.reads).toBe(words.READS_FS)
  })

  it('names the fork that started a script that forks again, and ends where a script forks itself', async () => {
    const found = await readSite(`${FORK}fork('/child.js')\n`, { 'child.js': "import { fork } from 'node:child_process'\nfork('/grandchild.js')\nfork('/child.js')\n", 'grandchild.js': CHILD })
    expect(found.rows).toEqual(['fs  grandchild.js:1'])
    expect(found.detection.rows[0]?.reads).toBe(FS_FROM_FORK(2, 'child.js'))
    expect(found.warnings).toEqual([])
  })

  it('gives a script that uses nothing no row', async () => {
    const found = await readSite(`${FORK}fork('/child.js')\n`, { 'child.js': "process.on('message', (message) => process.send(message))\n" })
    expect(found.rows).toEqual([])
    expect(found.warnings).toEqual([])
  })
})

describe('a script given as a URL beside the code', () => {
  it.each([
    ['written in the call', "fork(new URL('./jobs/child.js', import.meta.url))\n"],
    ['kept in a constant', "const script = new URL('./jobs/child.js', import.meta.url)\nfork(script)\n"],
    ['written from the root of the site', "fork(new URL('/jobs/child.js', import.meta.url))\n"]
  ])('%s: the file is read', async (_form, code) => {
    const found = await readSite(FORK + code, { 'jobs/child.js': CHILD })
    expect(found.rows).toEqual(['fs  jobs/child.js:1'])
    expect(found.warnings).toEqual([])
  })

  it('resolves it from the file that forks, not from the project', async () => {
    const found = await readSite("import './lib/start.js'\n", { 'lib/start.js': `${FORK}fork(new URL('./child.js', import.meta.url))\n`, 'lib/child.js': CHILD })
    expect(found.rows).toEqual(['fs  lib/child.js:1'])
    expect(found.detection.rows[0]?.reads).toBe(FS_FROM_FORK(2, 'lib/start.js'))
  })
})

describe('a script detection cannot read', () => {
  it.each([
    ['a path the code takes as it runs', "fork(process.argv[2])\n", null],
    ['a path the code joins from a name it is given', "fork('/' + name + '.js')\n", null],
    ['a file the site does not hold', "fork('/missing.js')\n", 'missing.js'],
    ['a URL whose file is not there', "fork(new URL('./gone/child.js', import.meta.url))\n", 'gone/child.js'],
    ['an address on another site', "fork('https://example.com/child.js')\n", 'https://example.com/child.js']
  ])('%s: a warning at the line of the fork', async (_case, code, shown) => {
    const found = await readSite(`${FORK}const name = prompt('Which?')\n${code}`)
    expect(found.warnings).toEqual(['not-declared main.js:3'])
    expect(found.detection.warnings[0]?.text).toBe(words.warnForkScript(shown))
    expect(found.rows).toEqual([])
  })

  it('warns once for a line, though two files of the site hold it', async () => {
    const found = await readSite("import './a.js'\nimport './b.js'\n", { 'a.js': "import './shared.js'\n", 'b.js': "import './shared.js'\n", 'shared.js': `${FORK}fork(globalThis.script)\n` })
    expect(found.warnings).toEqual(['not-declared shared.js:2'])
  })

  it('does not follow a fork inside a package: only the project\'s own code is', async () => {
    const files = {
      'node_modules/runner/package.json': '{ "name": "runner", "version": "1.0.0", "main": "index.js" }\n',
      'node_modules/runner/index.js': `${FORK}module.exports = () => fork(__dirname + '/child.js')\n`,
      'node_modules/runner/child.js': CHILD
    }
    const found = await readSite("import run from 'runner'\nrun()\n", files)
    expect(found.warnings).toEqual([])
    expect(found.rows).toEqual([])
  })
})

describe('where a path that starts with a slash leads', () => {
  const vite = (extra: Record<string, string>, framework = 'vite'): Record<string, string> => ({
    ...siteFiles(''),
    'orivon.json': `{ "framework": "${framework}" }\n`,
    'index.html': '<!doctype html>\n<html><body><script type="module" src="/src/main.js"></script></body></html>\n',
    'src/main.js': `${FORK}fork('/child.js')\n`,
    ...extra
  })

  it.each(['vite', 'react', 'vue', 'svelte'])('is the public folder of a %s project, which the build copies into the site', async (framework) => {
    const found = await detect(projectOf(vite({ 'public/child.js': CHILD }, framework)))
    expect(found.rows.map((row) => `${row.permission} ${row.file}:${String(row.line)}`)).toEqual(['fs public/child.js:1'])
    expect(found.warnings).toEqual([])
  })

  it('is the static folder of a SvelteKit project, where the framework has one by another name', async () => {
    const files = { ...vite({ 'static/child.js': CHILD }, 'sveltekit'), 'src/routes/+page.js': `${FORK}fork('/child.js')\n` }
    const found = await detect(projectOf(files))
    expect(found.rows.map((row) => `${row.permission} ${row.file}:${String(row.line)}`)).toEqual(['fs static/child.js:1'])
  })

  it('is not a file of the project outside it, which the build does not copy: the warning names where the file belongs', async () => {
    const found = await detect(projectOf(vite({ 'child.js': CHILD })))
    expect(found.rows).toEqual([])
    expect(found.warnings.map((warning) => `${warning.kind} ${warning.file}:${String(warning.line)} ${warning.text}`)).toEqual([`not-declared src/main.js:2 ${words.warnForkScript('public/child.js')}`])
  })
})
