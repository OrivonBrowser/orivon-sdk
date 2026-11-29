// What `preview` answers for a folder: the folder's own pinned index.html, and a move from the address without the closing slash to the
// one with it. The decision is the browser's own, synced; each `it` quotes the vector of the browser it takes its expectation from
// (src/loader/serve/tests/path.test.ts at the commit the SDK is synced at), asked here of the folder as `preview` holds it and over a
// real socket, with the line `preview` prints for each.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { BundleFile } from '../src/bundle/walk.ts'
import { answerRequest, holdSite } from '../src/preview/answer.ts'
import type { Answer } from '../src/preview/answer.ts'
import * as words from '../src/words.ts'
import { NAVIGATION, ask as send, bytesOf, previewCopy, start, text } from './preview-support.ts'

const ORIGIN = 'http://127.0.0.1:4781'
const BOTH: readonly Record<string, string>[] = [NAVIGATION, {}]

const fileOf = (relative: string): BundleFile => ({ relative, canonical: `/${relative.replace(/ /g, '%20')}`, absolute: `/site/${relative}`, size: 1 })
const held = (names: readonly string[], entry: unknown = 'index.html') => holdSite([...names, '.well-known/orivon.json'].map(fileOf), entry)
const ask = (site: ReturnType<typeof held>, path: string, headers: Record<string, string> = {}): Answer => answerRequest(site, `${ORIGIN}${path}`, new Headers(headers))

const SITE = held(['index.html', 'about/index.html', 'docs/guide/index.html', 'docs/readme.txt', 'caf%C3%A9/index.html', 'v1.2/index.html'])

describe('path.test.ts: a folder answers with its own index.html, from pinned files only', () => {
  it.each([
    ['/about/', 'about/index.html'],
    ['/docs/guide/', 'docs/guide/index.html'],
    ['/caf%C3%A9/', 'caf%C3%A9/index.html'],
    ['/v1.2/', 'v1.2/index.html'],
    ['/about/?tab=2', 'about/index.html']
  ])('%s answers with %s, for a page load and for any other request alike', (path, file) => {
    for (const headers of BOTH) expect(ask(SITE, path, headers)).toMatchObject({ status: 200, file: { relative: file }, type: 'text/html; charset=utf-8', why: 'folder' })
  })

  it.each([
    ['/about', '/about/', 'about/index.html'],
    ['/about?tab=2&x=%20', '/about/?tab=2&x=%20', 'about/index.html'],
    ['/about?', '/about/', 'about/index.html'],
    ['/docs/guide', '/docs/guide/', 'docs/guide/index.html'],
    ['/caf%C3%A9', '/caf%C3%A9/', 'caf%C3%A9/index.html'],
    ['/v1.2', '/v1.2/', 'v1.2/index.html']
  ])('%s is sent to %s, and the move names the file it will answer with, typed as that file is', (path, location, file) => {
    for (const headers of BOTH) expect(ask(SITE, path, headers)).toMatchObject({ status: 302, location, file: { relative: file }, type: 'text/html; charset=utf-8', why: 'folder' })
  })

  it('answers a path in this order: the exact pinned file, the folder index, the entry for a page load', () => {
    const site = held(['index.html', 'about', 'about/index.html', 'docs/index.html'])
    expect(ask(site, '/about', NAVIGATION)).toMatchObject({ status: 200, file: { relative: 'about' }, why: 'file' })
    expect(ask(site, '/about/', NAVIGATION)).toMatchObject({ status: 200, file: { relative: 'about/index.html' }, why: 'folder' })
    expect(ask(site, '/docs/', NAVIGATION)).toMatchObject({ status: 200, file: { relative: 'docs/index.html' }, why: 'folder' })
  })

  it('a single-page site with no folder index behaves as it did: the entry for a page load of a route, a refusal for anything else', () => {
    const site = held(['index.html', 'assets/app.js'])
    for (const path of ['/about', '/about/', '/user/42/']) {
      expect(ask(site, path, NAVIGATION)).toMatchObject({ status: 200, file: { relative: 'index.html' }, why: 'route' })
      expect(ask(site, path).status).toBe(404)
    }
  })

  it('a folder that pins files and no index.html is no folder to answer for, with its slash or without', () => {
    expect(ask(SITE, '/docs')).toMatchObject({ status: 404, reason: 'not in the pinned asset set' })
    expect(ask(SITE, '/docs/')).toMatchObject({ status: 404, reason: 'not a valid canonical asset path' })
    for (const path of ['/docs', '/docs/']) expect(ask(SITE, path, NAVIGATION)).toMatchObject({ status: 200, file: { relative: 'index.html' }, why: 'route' })
  })

  it('answers only a pinned index.html of the folder asked for: not one of another folder, another spelling or another name', () => {
    const site = held(['index.html', 'about/index.html', 'team/Index.html', 'team/index.htm', 'press/home.html'])
    for (const path of ['/about/team/', '/about/team', '/team/', '/team', '/press/', '/press', '/about/index.html/', '/ABOUT/']) expect(ask(site, path).status, path).toBe(404)
  })

  it('a path with a dot segment, encoded or not, or an empty segment is never read as a folder: it is refused before the URL parser tidies it', () => {
    for (const path of ['/x/../about/', '/x/%2e%2e/about/', '/%2E%2E/about/', '/about/./', '/about/%2e/', '/x/..%2Fabout/', '/about%2F/', '//about/', '/about//']) {
      for (const headers of BOTH) {
        const answer = ask(SITE, path, headers)
        expect(JSON.stringify(answer), path).not.toContain('about/index.html')
        expect(answer.status, path).not.toBe(302)
      }
      expect(ask(SITE, path).status, path).toBe(404)
    }
  })

  it('/ keeps its query in the move to an entry in a folder, and the move answers with the entry\'s own file', () => {
    const site = held(['index.html', 'app/index.html'], 'app/index.html')
    expect(ask(site, '/?ref=x&b=%20')).toMatchObject({ status: 302, location: '/app/index.html?ref=x&b=%20', file: { relative: 'app/index.html' }, type: 'text/html; charset=utf-8', why: 'entry' })
    expect(ask(site, '/?')).toMatchObject({ status: 302, location: '/app/index.html', file: { relative: 'app/index.html' }, why: 'entry' })
    expect(ask(held(['index.html']), '/?ref=x')).toMatchObject({ status: 200, file: { relative: 'index.html' }, why: 'root' })
  })

  it('the root is still the manifest\'s entry and nothing else: a folder index is not looked for at /', () => {
    expect(ask(held(['index.html', 'app/index.html'], 'app/index.html'), '/')).toMatchObject({ status: 302, location: '/app/index.html', why: 'entry' })
    expect(ask(held(['index.html', 'app/index.html'], null), '/').status).toBe(404)
    expect(ask(held(['index.html', 'app/index.html'], 'missing.html'), '/').status).toBe(404)
  })
})

describe('preview: what a folder is answered with, over a socket, and the line it prints', () => {
  it('answers a folder with its own index.html, to a page load and to any other request, and prints why', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    const lines = (): string[] => started.out.slice(3)
    for (const headers of [NAVIGATION, {}]) {
      const reply = await send(port, '/about/', { headers })
      expect(reply.status).toBe(200)
      expect(reply.headers['content-type']).toBe('text/html; charset=utf-8')
      expect(reply.body.equals(bytesOf(root, 'site', 'about', 'index.html'))).toBe(true)
    }
    const withQuery = await send(port, '/about/?x=1')
    expect(withQuery.status).toBe(200)
    expect(withQuery.body.equals(bytesOf(root, 'site', 'about', 'index.html'))).toBe(true)
    await send(port, '/about/index.html')
    expect(lines()).toEqual([
      words.previewRequest('GET', '/about/', 200, 'about/index.html', words.previewWhyFolder),
      words.previewRequest('GET', '/about/', 200, 'about/index.html', words.previewWhyFolder),
      words.previewRequest('GET', '/about/?x=1', 200, 'about/index.html', words.previewWhyFolder),
      words.previewRequest('GET', '/about/index.html', 200, 'about/index.html')
    ])
    expect(lines()[0]).toBe('GET /about/  200  about/index.html (the folder\'s own index.html)')
  })

  it('sends a folder without its slash to the one with it, query kept, with the type of the index it leads to, and prints why', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    const bare = await send(port, '/about')
    expect(bare.status).toBe(302)
    expect(bare.headers['location']).toBe('/about/')
    expect(bare.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(bare.body).toHaveLength(0)
    const queried = await send(port, '/about?x=1&y=%20', { headers: NAVIGATION })
    expect(queried.status).toBe(302)
    expect(queried.headers['location']).toBe('/about/?x=1&y=%20')
    const head = await send(port, '/about', { method: 'HEAD' })
    expect(head.status).toBe(302)
    expect(head.headers['location']).toBe('/about/')
    expect(started.out.slice(3)).toEqual([
      words.previewRequest('GET', '/about', 302, 'about/index.html', words.previewWhyFolderMoved),
      words.previewRequest('GET', '/about?x=1&y=%20', 302, 'about/index.html', words.previewWhyFolderMoved),
      words.previewRequest('HEAD', '/about', 302, 'about/index.html', words.previewWhyFolderMoved)
    ])
    expect(started.out[3]).toBe('GET /about  302  about/index.html (a folder: the address moves to the one with a closing slash)')
  })

  it('moves the root to an entry in a folder with its query, typed as the entry is, and prints the line of the move of the root', async () => {
    const root = previewCopy()
    writeFileSync(join(root, 'site', '.well-known', 'orivon.json'), `${JSON.stringify({ orivonApiVersion: 0, id: 'com.example.preview', name: 'Preview vector', version: '1.0.0', entry: 'about/index.html', capabilities: {} })}\n`)
    const started = await start(root)
    const port = started.at?.port as number
    const moved = await send(port, '/?ref=x')
    expect(moved.status).toBe(302)
    expect(moved.headers['location']).toBe('/about/index.html?ref=x')
    expect(moved.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(started.out.at(-1)).toBe(words.previewRequest('GET', '/?ref=x', 302, 'about/index.html', words.previewWhyMoved))
  })

  it('answers a folder that holds no index.html as a route with no file: the entry to a page load, a refusal to anything else', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    for (const [path, reason] of [['/docs/', 'not a valid canonical asset path'], ['/docs', 'not in the pinned asset set']] as const) {
      const page = await send(port, path, { headers: NAVIGATION })
      expect(page.status, path).toBe(200)
      expect(page.body.equals(bytesOf(root, 'site', 'index.html')), path).toBe(true)
      const other = await send(port, path)
      expect(other.status, path).toBe(404)
      expect(text(other), path).toBe(words.previewDenied(reason))
    }
    expect(started.out.slice(3)).toEqual([
      words.previewRequest('GET', '/docs/', 200, 'index.html', words.previewWhyRoute),
      words.previewRequest('GET', '/docs/', 404),
      words.previewRequest('GET', '/docs', 200, 'index.html', words.previewWhyRoute),
      words.previewRequest('GET', '/docs', 404)
    ])
  })

  it('answers a route with no file as before, and does not take a file of another folder for it', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    expect((await send(port, '/inbox/42', { headers: NAVIGATION })).status).toBe(200)
    expect((await send(port, '/inbox/42')).status).toBe(404)
    expect((await send(port, '/inbox/about/')).status).toBe(404)
    expect((await send(port, '/missing.js')).status).toBe(404)
  })

  it('reads a path with a dot segment or an empty segment as written, so none is answered with a folder\'s index', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    const about = bytesOf(root, 'site', 'about', 'index.html')
    for (const path of ['/x/../about/', '/x/%2e%2e/about/', '/about/./', '//about/', '/about//']) {
      expect((await send(port, path)).status, path).toBe(404)
      const page = await send(port, path, { headers: NAVIGATION })
      expect(page.body.equals(about), path).toBe(false)
      expect(page.status, path).toBe(200)
    }
  })
})
