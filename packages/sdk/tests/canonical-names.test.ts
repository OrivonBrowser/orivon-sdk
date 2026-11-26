import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DDOC_PATH, MANIFEST_PATH, diskSite, fileName } from '../src/site.ts'
import { BASE_MANIFEST } from './bundle-fixtures.ts'
import { project, run } from './bundle-support.ts'

const NO_ENV = {}
const NAMES = {
  'index.html': '<!doctype html>\n<title>Names</title>\n',
  'a b.css': 'body { margin: 0 }\n',
  'é.js': 'export {}\n',
  '100%.js': 'export {}\n',
  'dir one/x y.txt': 'x\n'
}

describe('a file name the URL parser escapes', () => {
  it('is listed by hash as the browser requests it and found by the readers as the file it names', () => {
    expect(fileName('a%20b.css')).toBe('a b.css')
    expect(fileName('a b.css')).toBe('a b.css')
    expect(fileName('100%25.js')).toBe('100%.js')
    expect(fileName('bad%zz')).toBeUndefined()
    const site = diskSite(join(project(NAMES), 'site'))
    expect(site.read('%C3%A9.js')?.toString()).toBe('export {}\n')
    expect(site.read('dir%20one/x%20y.txt')?.toString()).toBe('x\n')
    expect(site.read('100%25.js')?.toString()).toBe('export {}\n')
    expect(site.read('100%.js')).toBeUndefined()
    expect(site.read('a%2Fb')).toBeUndefined()
  })

  it('passes hash and then check, which finds every file listed and none missing', async () => {
    const root = project(NAMES)
    expect((await run(root, NO_ENV, 'hash')).code).toBe(0)
    const manifest = JSON.parse(readFileSync(join(root, 'site', MANIFEST_PATH), 'utf8')) as { assets: string[] }
    expect(manifest.assets).toEqual(['%C3%A9.js', '100%25.js', 'a%20b.css', 'dir%20one/x%20y.txt'])
    const checked = await run(root, NO_ENV, 'check')
    expect(checked.out.filter((line) => /^(problem|warning)/.test(line))).toEqual([])
    expect(checked.out).toContain('the manifest, the files and the capability keys checked · 0 problems, 0 warnings')
    expect(checked.code).toBe(0)
  })

  it('is the entry however it is spelled: hash keeps it out of assets and check finds it', async () => {
    for (const entry of ['my page.html', 'my%20page.html']) {
      const root = project({ 'my page.html': '<title>x</title>', 'a b.css': 'x' }, { ...BASE_MANIFEST, entry })
      expect((await run(root, NO_ENV, 'hash')).code).toBe(0)
      expect((JSON.parse(readFileSync(join(root, 'site', MANIFEST_PATH), 'utf8')) as { assets: string[] }).assets).toEqual(['a%20b.css'])
      expect((await run(root, NO_ENV, 'hash', '--check')).code).toBe(0)
      const checked = await run(root, NO_ENV, 'check')
      expect(checked.out.filter((line) => /^(problem|warning)/.test(line)), entry).toEqual([])
    }
  })

  it('still reports a file the manifest lists that the folder does not hold, and one it does not list', async () => {
    const root = project({ 'index.html': 'x', 'a b.css': 'x' }, { ...BASE_MANIFEST, assets: ['a%20b.css', 'gone%20file.css'] })
    const checked = await run(root, NO_ENV, 'check')
    expect(checked.out.filter((line) => /^problem/.test(line))).toEqual([`problem ${MANIFEST_PATH}: assets[1] names "gone%20file.css", which is not a file in the site folder`])
    expect(checked.out.some((line) => line.includes(DDOC_PATH))).toBe(false)
    const unlisted = await run(project({ 'index.html': 'x', 'a b.css': 'x', 'c d.css': 'x' }, { ...BASE_MANIFEST, assets: ['a%20b.css'] }), NO_ENV, 'check')
    expect(unlisted.out.filter((line) => /^warning/.test(line))).toEqual([`warning ${MANIFEST_PATH}: c d.css is in the site folder but not in assets: run orivon-sdk hash`])
  })
})
