// How `bundleForked` finds the file of an output that each forked script is shipped as, and what it leaves alone: a path is the file
// of that address (the output's own copy replaced, or the file put there when the output holds none), a URL beside the code is the
// file whose bytes are the script's, and a script no file of the output is, is left as the build wrote it with a warning at the fork.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bundleForked } from '../src/bundle/forked.ts'
import { walkSite } from '../src/bundle/walk.ts'
import type { ForkedScript } from '../src/detect/types.ts'
import * as words from '../src/words.ts'
import { folder, projectOf, SHIM } from './own-bundler-support.ts'
import { writeFiles } from './bundle-fixtures.ts'

const CHILD = "import fs from 'node:fs'\nfs.writeFileSync('out.txt', 'x')\n"
const SOURCE = { 'orivon.json': '{ "framework": "html" }\n', 'package.json': '{ "name": "acme", "version": "1.0.0" }\n', 'index.html': '<!doctype html><title>t</title>\n', 'child.js': CHILD, 'other.js': "process.send('other')\n" }
const fork = (file: string, address: string | null, line = 2): ForkedScript => ({ file, address, fork: { file: 'main.js', line } })

/** The project of `SOURCE` and an output folder that holds `output`, listed as `build` lists it. */
function made (output: Record<string, string>): { project: ReturnType<typeof projectOf>, files: ReturnType<typeof walkSite>['files'], scratch: string } {
  const project = projectOf(SOURCE)
  const out = writeFiles(folder(), { 'index.html': SOURCE['index.html'], ...output })
  return { project, files: walkSite(out).files, scratch: `${folder()}/scratch` }
}

describe('bundleForked', () => {
  it('replaces the output\'s own copy of a script a path names, and no other file', async () => {
    const { project, files, scratch } = made({ 'child.js': CHILD, 'other.js': 'untouched\n' })
    const found = await bundleForked({ project, forks: [fork('child.js', 'child.js')], files, shim: SHIM, scratch })
    expect(found.findings).toEqual([])
    expect(found.placed).toEqual(['child.js'])
    const byName = new Map(found.files.map((file) => [file.relative, file]))
    expect(readFileSync(byName.get('child.js')?.absolute ?? '', 'utf8')).not.toBe(CHILD)
    expect(byName.get('child.js')?.canonical).toBe('/child.js')
    expect(byName.get('child.js')?.size).toBe(Buffer.byteLength(readFileSync(byName.get('child.js')?.absolute ?? '', 'utf8')))
    expect(byName.get('other.js')?.absolute).toBe(files.find((file) => file.relative === 'other.js')?.absolute)
    expect(found.files).toHaveLength(files.length)
  })

  it('puts the bundle at the address where the output holds no file there', async () => {
    const { project, files, scratch } = made({})
    const found = await bundleForked({ project, forks: [fork('child.js', 'jobs/child.js')], files, shim: SHIM, scratch })
    expect(found.placed).toEqual(['jobs/child.js'])
    expect(found.files.map((file) => file.relative).sort()).toEqual(['index.html', 'jobs/child.js'])
    expect(found.files.find((file) => file.relative === 'jobs/child.js')?.canonical).toBe('/jobs/child.js')
  })

  it('finds a script named beside the code as every script file of the output that is its bytes, but not a file a path names for another script', async () => {
    const { project, files, scratch } = made({ 'assets/child-1a2b.js': CHILD, 'assets/child-9z.js': CHILD, 'again/child.js': CHILD })
    const found = await bundleForked({ project, forks: [fork('other.js', 'again/child.js'), fork('child.js', null)], files, shim: SHIM, scratch })
    expect(found.findings).toEqual([])
    expect(found.placed.sort()).toEqual(['again/child.js', 'assets/child-1a2b.js', 'assets/child-9z.js'])
    const text = (name: string): string => readFileSync(found.files.find((file) => file.relative === name)?.absolute ?? '', 'utf8')
    expect(text('again/child.js')).toContain('other')
    expect(text('again/child.js')).not.toContain('out.txt')
    expect(text('assets/child-1a2b.js')).toContain('out.txt')
    expect(text('assets/child-9z.js')).toContain('out.txt')
  })

  it('leaves a script named beside the code that no file of the output is, and says so at its fork', async () => {
    const { project, files, scratch } = made({ 'assets/child-1a2b.js': `${CHILD}// a bundler changed it\n` })
    const found = await bundleForked({ project, forks: [fork('child.js', null, 7)], files, shim: SHIM, scratch })
    expect(found.placed).toEqual([])
    expect(found.findings).toEqual([{ level: 'warning', file: 'main.js:7', what: words.forkedNotShipped('child.js') }])
    expect(found.files.map((file) => file.absolute)).toEqual(files.map((file) => file.absolute))
  })

  it('names a file that is no script the output can serve as one: a file of another kind with the same bytes is not the script', async () => {
    const { project, files, scratch } = made({ 'assets/child.txt': CHILD })
    const found = await bundleForked({ project, forks: [fork('child.js', null)], files, shim: SHIM, scratch })
    expect(found.placed).toEqual([])
    expect(found.findings.map((finding) => finding.what)).toEqual([words.forkedNotShipped('child.js')])
  })

  it('gives the files back as they were, and starts no bundler, where nothing is forked', async () => {
    const { project, files, scratch } = made({ 'child.js': CHILD })
    const found = await bundleForked({ project, forks: [], files, shim: '/no/such/shim', scratch })
    expect(found).toEqual({ files, placed: [], findings: [] })
  })

  it('says a shim that cannot bundle as a problem at the first script, and changes no file', async () => {
    const { project, files, scratch } = made({ 'child.js': CHILD })
    const found = await bundleForked({ project, forks: [fork('child.js', 'child.js')], files, shim: '/no/such/shim', scratch })
    expect(found.placed).toEqual([])
    expect(found.findings).toHaveLength(1)
    expect(found.findings[0]).toMatchObject({ level: 'problem', file: 'child.js' })
    expect(found.files).toEqual(files)
  })
})
