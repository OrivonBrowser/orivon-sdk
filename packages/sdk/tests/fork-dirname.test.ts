// `fork(path.join(__dirname, 'child.js'))`: the path a program for Node writes for the script beside it. `build` writes the call
// with the script's address on the site and puts the script's bundle there.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { rewriteDirnameForks } from '../src/detect/dirname-fork.ts'
import { plainSite, runCli, writeFolder, writeFolderWithVite } from './docs-pages-support.ts'
import { withShim } from './docs-pages-checks.ts'

vi.setConfig({ testTimeout: 180_000 })

const app = writeFolder({ 'src/main.js': '', 'src/child.js': '', 'jobs/a.js': '' })
const rewrite = (code: string): string | undefined => rewriteDirnameForks(code, join(app, 'src', 'main.js'), app)

describe('a path a fork takes from its file\'s folder', () => {
  it('is written as the script\'s address, in each shape', () => {
    expect(rewrite("fork(path.join(__dirname, 'child.js'))")).toBe('fork("/src/child.js")')
    expect(rewrite("cp.fork(resolve(__dirname, '..', 'jobs', 'a.js'), ['x'])")).toBe('cp.fork("/jobs/a.js", [\'x\'])')
    expect(rewrite("fork(__dirname + '/child.js')")).toBe('fork("/src/child.js")')
    expect(rewrite('fork(`${__dirname}/child.js`)')).toBe('fork("/src/child.js")')
    expect(rewrite("fork(join(import.meta.dirname, 'child.js'))")).toBe('fork("/src/child.js")')
    expect(rewrite("const script = path.join(__dirname, 'child.js')\nfork(script)")).toBe('const script = "/src/child.js"\nfork(script)')
  })

  it('is written for each function\'s own constant of one name', () => {
    const one = "const script = path.join(__dirname, 'child.js')\n"
    expect(rewrite(`function a () { ${one} fork(script) }\nfunction b () { ${one} fork(script) }`)).not.toContain('__dirname')
  })

  it('is the project\'s own where it declares __dirname, or no file is beside the code', () => {
    expect(rewrite("const __dirname = '/workers'\nfork(path.join(__dirname, 'child.js'))")).toBeUndefined()
    expect(rewrite("fork(path.join(__dirname, 'elsewhere.js'))")).toBeUndefined()
  })

  it('is left alone when the app makes it as it runs, and outside a fork', () => {
    expect(rewrite("fork(path.join(__dirname, name))")).toBeUndefined()
    expect(rewrite("fork('/child.js'); readFile(path.join(__dirname, 'a.txt'))")).toBeUndefined()
  })
})

const MAIN = "import { fork } from 'node:child_process'\nimport path from 'node:path'\nfork(path.join(__dirname, 'jobs', 'child.js'))\n"
const CHILD = "import { stamp } from './stamp.js'\nprocess.send(stamp)\n"
const JOBS = { 'jobs/child.js': CHILD, 'jobs/stamp.js': "export const stamp = 'stamped by a file beside the script'\n" }

const scripts = (dir: string): string => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js')).map((name) => readFileSync(join(dir, name), 'utf8')).join('\n')

describe('build of a site that forks a script beside the code', () => {
  it('bundles it with its imports at its address, for a site of plain pages', withShim('aliases', async () => {
    const dir = writeFolder(plainSite(MAIN, 'main.js', JOBS))
    const run = await runCli(dir, ['build'], undefined, 150_000)
    expect(run.code, run.text).toBe(0)
    expect(readFileSync(join(dir, 'dist/jobs/child.js'), 'utf8')).toContain('stamped by a file beside the script')
    expect(scripts(join(dir, 'dist'))).toContain('"/jobs/child.js"')
  }))

  it('does the same in a Vite project', withShim('aliases', async () => {
    const dir = writeFolderWithVite({
      'orivon.json': '{ "framework": "vite" }',
      'package.json': '{ "name": "acme-fork", "version": "1.0.0" }',
      'index.html': '<!doctype html><title>t</title><script type="module" src="/src/main.js"></script>\n',
      'src/main.js': MAIN,
      'src/jobs/child.js': CHILD,
      'src/jobs/stamp.js': JOBS['jobs/stamp.js']
    })
    const run = await runCli(dir, ['build'], undefined, 150_000)
    expect(run.code, run.text).toBe(0)
    expect(readFileSync(join(dir, 'dist/src/jobs/child.js'), 'utf8')).toContain('stamped by a file beside the script')
    expect(scripts(join(dir, 'dist/assets'))).toContain('/src/jobs/child.js')
  }))
})
