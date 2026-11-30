// `orivon-sdk build` of a page that holds a handler of an element: the early file is written into the site folder beside the page, holding the handlers of the elements
// and of the window; the manifest lists it as an asset, and `hash`, `check` and `pack` take the folder as the build left it.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { ENV, handBuilt, treeOf } from './build-support.ts'
import { run } from './bundle-support.ts'

vi.setConfig({ testTimeout: 60_000 })

const IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
const page = (body: string, onBody = ''): string => `<!doctype html>\n<html>\n<head>\n<title>x</title>\n</head>\n<body${onBody}>${body}</body>\n</html>\n`
const FALLBACK = `<img src="${IMAGE}" onerror="this.src='fallback.png'">`
const BOTH = page(`${FALLBACK}<button onclick="go()">Go</button>`, ' onload="ready()"')

describe('build, a page with an image that has a fallback', () => {
  it('writes the early file, and counts the files that hold attributes: the early file alone', async () => {
    const root = handBuilt({ 'index.html': page(FALLBACK) })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    const files = treeOf(join(root, 'out/site'))
    const early = files.find((path) => /^index\.early\.[0-9a-f]{12}\.js$/.test(path)) ?? ''
    expect(early).not.toBe('')
    expect(files.filter((path) => /\.handlers\./.test(path))).toEqual([])
    const file = readFileSync(join(root, 'out/site', early), 'utf8')
    expect(file).toContain("this.src='fallback.png'")
    expect(file).not.toContain('orivon-body-read')
    expect(ran.out[1]).toBe('Prepared 1 page: on... attributes moved into 1 file')
    const text = readFileSync(join(root, 'out/site/index.html'), 'utf8')
    expect(text.indexOf(`src="./${early}"`)).toBeGreaterThan(-1)
    expect(text.indexOf(`src="./${early}"`)).toBeLessThan(text.indexOf('<img'))
  })

  it('writes the window\'s handler of a page that holds one into the same file, and counts one file', async () => {
    const root = handBuilt({ 'index.html': BOTH })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    const files = treeOf(join(root, 'out/site'))
    const early = files.find((path) => /^index\.early\.[0-9a-f]{12}\.js$/.test(path)) ?? ''
    expect(early).not.toBe('')
    expect(files.filter((path) => /\.handlers\./.test(path))).toEqual([])
    const file = readFileSync(join(root, 'out/site', early), 'utf8')
    expect(file).toContain('ready()')
    expect(file).toContain("this.src='fallback.png'")
    expect(ran.out[1]).toBe('Prepared 1 page: on... attributes moved into 1 file')
    const text = readFileSync(join(root, 'out/site/index.html'), 'utf8')
    expect(text.indexOf(`src="./${early}"`)).toBeLessThan(text.indexOf('<img'))
    expect(text.indexOf(`src="./${early}"`)).toBeLessThan(text.indexOf('<body'))
  })

  it('counts a page whose name holds .inline. for what the build wrote of it, never for the name: the early file of notes.inline.html is no inline script', async () => {
    const root = handBuilt({ 'index.html': page(FALLBACK), 'notes.inline.html': page(FALLBACK) })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    expect(treeOf(join(root, 'out/site')).filter((path) => /^notes\.inline\.early\.[0-9a-f]{12}\.js$/.test(path))).toHaveLength(1)
    expect(ran.out[1]).toBe('Prepared 2 pages: on... attributes moved into 2 files')
  })

  it('counts the inline script of such a page as an inline script, and its early file as an early file', async () => {
    const root = handBuilt({ 'index.html': page(FALLBACK), 'notes.inline.html': page(`<script>go()</script>${FALLBACK}`) })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    expect(ran.out[1]).toBe('Prepared 2 pages: inline scripts moved into 1 file and on... attributes moved into 2 files')
  })

  it('lists the file in the manifest it writes, so the bundle hash covers them, and leaves a folder hash --check, check and pack accept', async () => {
    const root = handBuilt({ 'index.html': BOTH })
    const ran = await run(root, ENV, 'build', '--no-run')
    const manifest = JSON.parse(readFileSync(join(root, 'out/site/.well-known/orivon.json'), 'utf8')) as { assets: string[] }
    expect(manifest.assets.filter((path) => /\.early\.[0-9a-f]{12}\.js$/.test(path))).toHaveLength(1)
    expect(await run(root, ENV, 'hash', '--check')).toMatchObject({ code: 0, out: [ran.out.at(-1)] })
    expect(await run(root, ENV, 'check')).toMatchObject({ code: 0 })
    expect((await run(root, ENV, 'pack')).code).toBe(0)
  })

  it('writes the same bytes, the same names and the same bundle hash when it runs again', async () => {
    const root = handBuilt({ 'index.html': BOTH })
    const first = await run(root, ENV, 'build', '--no-run')
    const again = await run(root, ENV, 'build', '--no-run')
    expect(again.out).toEqual(first.out)
  })
})
