// What `preview` tries to find a file asked below a route: a fixed, small number of leading folders, so a request that writes thousands of
// folders costs the same as one that writes a few. The count of tries is the proof, not a clock.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { walkSite } from '../src/bundle/walk.ts'
import { NEARER_FOLDERS, holdSite, nearerFile, nearerPaths } from '../src/preview/answer.ts'
import { temporary } from './bundle-support.ts'

const folders = (count: number, file = 'x.js'): string => `/${'a/'.repeat(count)}${file}`

describe('the paths nearerFile tries for a file asked below a route', () => {
  it('are the path with its first folder taken off, then its first two, and so on to the file\'s own name', () => {
    expect(nearerPaths('/inbox/42/assets/app.js')).toEqual(['42/assets/app.js', 'assets/app.js', 'app.js'])
    expect(nearerPaths('/app.js')).toEqual([])
    expect(nearerPaths('/inbox/app.js?x=1#y')).toEqual(['app.js'])
  })

  it('are never more than NEARER_FOLDERS, however many folders the request writes: the number of tries is flat', () => {
    expect(NEARER_FOLDERS).toBeGreaterThanOrEqual(4)
    expect(NEARER_FOLDERS).toBeLessThanOrEqual(16)
    const tries = [3, NEARER_FOLDERS, NEARER_FOLDERS + 1, 100, 1000, 7000].map((count) => nearerPaths(folders(count)).length)
    expect(tries).toEqual([3, NEARER_FOLDERS, NEARER_FOLDERS, NEARER_FOLDERS, NEARER_FOLDERS, NEARER_FOLDERS])
  })

  it('are the leading folders, the ones a route puts in front of a page\'s own files', () => {
    const paths = nearerPaths(folders(50))
    expect(paths[0]).toBe(`${'a/'.repeat(49)}x.js`)
    expect(paths.at(-1)).toBe(`${'a/'.repeat(50 - NEARER_FOLDERS)}x.js`)
  })
})

describe('nearerFile, over a site that holds a file at the root', () => {
  const site = (): ReturnType<typeof holdSite> => {
    const root = temporary()
    mkdirSync(join(root, 'assets'), { recursive: true })
    writeFileSync(join(root, 'index.html'), '<!doctype html>')
    writeFileSync(join(root, 'x.js'), 'x')
    writeFileSync(join(root, 'assets', 'y.js'), 'y')
    return holdSite(walkSite(root).files, 'index.html')
  }
  const script = new Headers({ 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'script' })

  it('finds the file below a route of as many parts as it tries, and none below a longer one', () => {
    const held = site()
    expect(nearerFile(held, folders(NEARER_FOLDERS), script)).toBe('x.js')
    expect(nearerFile(held, folders(NEARER_FOLDERS + 1), script)).toBeUndefined()
    expect(nearerFile(held, `/${'a/'.repeat(NEARER_FOLDERS)}assets/y.js`, script)).toBe('assets/y.js')
  })

  it('says nothing for a page load, a missing file, and a path of thousands of folders that holds none', () => {
    const held = site()
    expect(nearerFile(held, '/inbox/x.js', new Headers({ 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }))).toBeUndefined()
    expect(nearerFile(held, '/inbox/missing.js', script)).toBeUndefined()
    expect(nearerFile(held, folders(7000, 'missing.js'), script)).toBeUndefined()
  })
})
