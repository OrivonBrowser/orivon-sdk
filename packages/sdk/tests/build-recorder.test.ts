// `orivon-sdk build` of a page that holds a handler for an event a resource fires by itself: the recorder file and the handlers file are written into the
// site folder beside the page, the manifest lists both as assets, and `hash`, `check` and `pack` take the folder as the build left it.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { recorderFile } from '../src/bundle/page-recorder.ts'
import { ENV, handBuilt, treeOf } from './build-support.ts'
import { run } from './bundle-support.ts'

vi.setConfig({ testTimeout: 60_000 })

const IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
const PAGE = `<!doctype html>\n<html>\n<head>\n<title>x</title>\n</head>\n<body><img src="${IMAGE}" onerror="this.src='fallback.png'"></body>\n</html>\n`

describe('build, a page with an image that has a fallback', () => {
  it('writes the recorder file beside the handlers file, tells each by its name, and counts the files that hold attributes', async () => {
    const root = handBuilt({ 'index.html': PAGE })
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    const files = treeOf(join(root, 'out/site'))
    const recorder = files.find((path) => /^index\.recorder\.[0-9a-f]{12}\.js$/.test(path)) ?? ''
    const handlers = files.find((path) => /^index\.handlers\.[0-9a-f]{12}\.js$/.test(path)) ?? ''
    expect(recorder).not.toBe('')
    expect(handlers).not.toBe('')
    expect(readFileSync(join(root, 'out/site', recorder), 'utf8')).toBe(recorderFile())
    expect(ran.out[1]).toBe('Prepared 1 page: on... attributes moved into 1 file')
    const page = readFileSync(join(root, 'out/site/index.html'), 'utf8')
    expect(page.indexOf(`src="./${recorder}"`)).toBeGreaterThan(-1)
    expect(page.indexOf(`src="./${recorder}"`)).toBeLessThan(page.indexOf('<img'))
    expect(page.indexOf(`src="./${handlers}"`)).toBeGreaterThan(page.indexOf('<img'))
  })

  it('lists both files in the manifest it writes, so the bundle hash covers them, and leaves a folder hash --check, check and pack accept', async () => {
    const root = handBuilt({ 'index.html': PAGE })
    const ran = await run(root, ENV, 'build', '--no-run')
    const manifest = JSON.parse(readFileSync(join(root, 'out/site/.well-known/orivon.json'), 'utf8')) as { assets: string[] }
    expect(manifest.assets.filter((path) => /\.(?:recorder|handlers)\.[0-9a-f]{12}\.js$/.test(path))).toHaveLength(2)
    expect(await run(root, ENV, 'hash', '--check')).toMatchObject({ code: 0, out: [ran.out.at(-1)] })
    expect(await run(root, ENV, 'check')).toMatchObject({ code: 0 })
    expect((await run(root, ENV, 'pack')).code).toBe(0)
  })

  it('writes the same bytes, the same names and the same bundle hash when it runs again', async () => {
    const root = handBuilt({ 'index.html': PAGE })
    const first = await run(root, ENV, 'build', '--no-run')
    const again = await run(root, ENV, 'build', '--no-run')
    expect(again.out).toEqual(first.out)
  })
})
