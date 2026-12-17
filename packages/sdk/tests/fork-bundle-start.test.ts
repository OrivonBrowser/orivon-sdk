// What `start` answers for a script a component forks: the address the fork names answers the script as `build` ships it, bundled
// for Orivon, behind the proxy that is in front of the project's own dev server, and again after an edit of the script or of a
// file it imports. A script that cannot be bundled is answered with the reason and said at the terminal once. Any other address goes
// on to the dev server as before.
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { forkedServer } from '../src/dev/forked.ts'
import { detect } from '../src/detect/index.ts'
import * as words from '../src/words.ts'
import { projectOf } from './adapter-support.ts'
import { ENV, start } from './dev-site-support.ts'
import { reactProject } from './docs-pages-fixtures.ts'
import { plainSite, writeFolder } from './docs-pages-support.ts'
import { SHIM } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const PACKAGE = {
  'node_modules/tiny-greeting/package.json': '{ "name": "tiny-greeting", "version": "1.0.0", "main": "index.js" }\n',
  'node_modules/tiny-greeting/index.js': "exports.greeting = (name) => 'the package says hi to ' + name\n"
}
const CHILD = "import { writeFileSync } from 'node:fs'\nimport { greeting } from 'tiny-greeting'\nimport { stamp } from './stamp.js'\n\nwriteFileSync('out.txt', greeting('child') + stamp)\nprocess.send('written')\n"
const STAMP = "export const stamp = ' (stamped by a file beside the script)'\n"
const VITE = join(REPO_ROOT, 'node_modules/vite')
const FORK = "import { fork } from 'node:child_process'\n"

/** `start` in the folder `dir` with the shim of this run's, once it says where to open it. */
async function started (dir: string): Promise<{ base: string, out: string[], stop: () => Promise<number> }> {
  const run = await start(dir, [], { quietMs: 20 }, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
  await Promise.race([run.line((line) => line.startsWith('Web3site ready')), run.done.then((code) => { throw new Error(`start ended with ${String(code)}: ${run.out.join(' | ')}`) })])
  return { base: `http://127.0.0.1:${String(run.port)}`, out: run.out, stop: run.stop }
}

const bare = (text: string): string[] => [...text.matchAll(/(?:^|[;{}\n])\s*(?:import|export)\s*(?:[^'"\n;]*?\sfrom\s*)?["']([^"']+)["']/g)].map((one) => one[1] as string)

describe('start in a site of plain pages', () => {
  const files = plainSite(`${FORK}fork('/child.js')\n`, 'main.js', { ...PACKAGE, 'child.js': CHILD, 'stamp.js': STAMP })

  it('answers the address a fork writes with the script bundled for Orivon, as a script that is never kept', async () => {
    const run = await started(writeFolder(files))
    const answer = await fetch(`${run.base}/child.js`)
    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-type')).toMatch(/^text\/javascript/)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    const text = await answer.text()
    expect(bare(text)).toEqual([])
    expect(text).toContain('the package says hi to')
    expect(text).toContain('stamped by a file beside the script')
    expect(text).not.toBe(CHILD)
    expect(await run.stop()).toBe(0)
  })

  it('answers a query on the address and a HEAD request as it answers the address', async () => {
    const run = await started(writeFolder(files))
    expect((await fetch(`${run.base}/child.js?t=17`)).status).toBe(200)
    const head = await fetch(`${run.base}/child.js`, { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
    expect(Number(head.headers.get('content-length'))).toBeGreaterThan(CHILD.length)
    await run.stop()
  })

  it('bundles again once the script, or a file it imports, has changed, and not before', async () => {
    const dir = writeFolder(files)
    const run = await started(dir)
    const first = await (await fetch(`${run.base}/child.js`)).text()
    expect(await (await fetch(`${run.base}/child.js`)).text()).toBe(first)
    writeFileSync(join(dir, 'stamp.js'), "export const stamp = ' (a second stamp)'\n")
    const second = await (await fetch(`${run.base}/child.js`)).text()
    expect(second).toContain('a second stamp')
    expect(second).not.toContain('stamped by a file beside the script')
    writeFileSync(join(dir, 'child.js'), `${CHILD}process.send('an edit of the script itself')\n`)
    expect(await (await fetch(`${run.base}/child.js`)).text()).toContain('an edit of the script itself')
    await run.stop()
  })

  it('leaves every other address to the dev server', async () => {
    const run = await started(writeFolder(files))
    const page = await fetch(`${run.base}/`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('<script')
    expect((await fetch(`${run.base}/missing.js`)).status).toBe(404)
    await run.stop()
  })

  it('answers a script named beside the code at its own place', async () => {
    const run = await started(writeFolder(plainSite(`${FORK}fork(new URL('./jobs/child.js', import.meta.url))\n`, 'main.js', { ...PACKAGE, 'jobs/child.js': CHILD, 'jobs/stamp.js': STAMP })))
    const text = await (await fetch(`${run.base}/jobs/child.js`)).text()
    expect(bare(text)).toEqual([])
    expect(text).toContain('the package says hi to')
    await run.stop()
  })

  it('answers a script that imports a Node module the shim has none for with the reason, says it at the terminal once, and answers the script again once it is mended', async () => {
    const dir = writeFolder(plainSite(`${FORK}fork('/child.js')\n`, 'main.js', { 'child.js': "import cluster from 'node:cluster'\ncluster.isPrimary\n" }))
    const run = await started(dir)
    for (let again = 0; again < 3; again += 1) {
      const answer = await fetch(`${run.base}/child.js`)
      expect(answer.status).toBe(500)
      expect(await answer.text()).toMatch(/problem child\.js:1: .*cluster.* is a Node builtin the Orivon shim has no module for/)
    }
    expect(run.out.filter((line) => /problem child\.js:1: .*is a Node builtin the Orivon shim has no module for/.test(line))).toHaveLength(1)
    writeFileSync(join(dir, 'child.js'), "process.send('mended')\n")
    const mended = await fetch(`${run.base}/child.js`)
    expect(mended.status).toBe(200)
    expect(await mended.text()).toContain('mended')
    await run.stop()
  })

  it('answers nothing special for a site that forks nothing', async () => {
    const run = await started(writeFolder(plainSite("console.log('hi')\n", 'main.js', { 'child.js': CHILD })))
    expect(await (await fetch(`${run.base}/child.js`)).text()).toBe(CHILD)
    await run.stop()
  })
})

describe.skipIf(!existsSync(join(VITE, 'bin/vite.js')))('start in a project Vite serves', () => {
  const app = `${FORK}export default function App () {\n  fork('/child.js')\n  fork(new URL('./other.js', import.meta.url))\n  return null\n}\n`
  const files = { ...reactProject(app), ...PACKAGE, 'public/child.js': CHILD, 'public/stamp.js': STAMP, 'src/other.js': CHILD, 'src/stamp.js': STAMP }

  it('answers both addresses with the script bundled: the path the fork writes, and the script\'s own path under the project, which is where Vite serves it', async () => {
    const dir = writeFolder(files)
    mkdirSync(join(dir, 'node_modules'), { recursive: true })
    symlinkSync(VITE, join(dir, 'node_modules/vite'), 'dir')
    const run = await started(dir)
    for (const address of ['/child.js', '/src/other.js']) {
      const text = await (await fetch(`${run.base}${address}`)).text()
      expect(bare(text), address).toEqual([])
      expect(text, address).toContain('the package says hi to')
    }
    await run.stop()
  })
})

describe('a script named beside the code in a project whose dev server gives it an address start cannot know', () => {
  it('is left to the dev server and said once, at the line of the fork', async () => {
    const project = projectOf({ ...plainSite(`${FORK}fork(new URL('./child.js', import.meta.url))\n`, 'main.js', { 'child.js': CHILD }), 'orivon.json': '{ "framework": "next" }\n' })
    const detected = await detect(project)
    const said: string[] = []
    const server = forkedServer({ now: () => ({ project, detected: { ...detected, forks: [{ file: 'child.js', address: null, fork: { file: 'main.js', line: 2 } }] } }), shim: SHIM, say: (finding) => { said.push(words.findingLine(finding)) } })
    expect(server.answer('/child.js')).toBeUndefined()
    expect(server.answer('/child.js')).toBeUndefined()
    expect(said).toEqual([words.findingLine({ level: 'warning', file: 'main.js:2', what: words.forkedServedAsIs('child.js') })])
    await server.close()
  })
})
