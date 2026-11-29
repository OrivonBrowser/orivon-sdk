import { readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadCompat } from '../src/compat.ts'
import { PREVIEW_PORT } from '../src/commands/preview.ts'
import { problem } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { builtCopy, ENV } from './build-support.ts'
import { run, temporary } from './bundle-support.ts'
import { NAVIGATION, SECRET, ask, bytesOf, freePort, listens, previewCopy, raw, start, text } from './preview-support.ts'

const SYNCED = words.doctorSyncedAt(loadCompat().at(-1)?.commit ?? '', loadCompat().at(-1)?.orivonVersion ?? null)

describe('preview: what it says first', () => {
  it('names the folder, the address and the Orivon whose answers it gives, then what it is not', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    expect(started.at?.address).toBe('127.0.0.1')
    expect(started.out).toEqual([
      words.previewServing('site', `http://127.0.0.1:${String(port)}`, SYNCED),
      words.previewOpen,
      words.previewNot
    ])
    expect(await started.stop()).toBe(0)
  })

  it('says the Orivon the answers are the answers of is the one the files were synced at', async () => {
    const synced = JSON.parse(readFileSync(new URL('../../../SOURCE.json', import.meta.url), 'utf8')) as { commit: string }
    expect(loadCompat().at(-1)?.commit).toBe(synced.commit)
  })
})

describe('preview: a line for each request', () => {
  it('prints the file each path was answered with, and why when it is not the file the path names', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    const lines = (): string[] => started.out.slice(3)
    await ask(port, '/')
    await ask(port, '/app.js')
    await ask(port, '/docs/a%20b.css')
    await ask(port, '/about/', { headers: NAVIGATION })
    await ask(port, '/about')
    await ask(port, '/docs/', { headers: NAVIGATION })
    await ask(port, '/inbox/42', { headers: NAVIGATION })
    await ask(port, '/missing.js')
    await ask(port, '/.hidden/note.txt')
    expect(lines()).toEqual([
      words.previewRequest('GET', '/', 200, 'index.html', words.previewWhyRoot),
      words.previewRequest('GET', '/app.js', 200, 'app.js'),
      words.previewRequest('GET', '/docs/a%20b.css', 200, 'docs/a b.css'),
      words.previewRequest('GET', '/about/', 200, 'about/index.html', words.previewWhyFolder),
      words.previewRequest('GET', '/about', 302, 'about/index.html', words.previewWhyFolderMoved),
      words.previewRequest('GET', '/docs/', 200, 'index.html', words.previewWhyRoute),
      words.previewRequest('GET', '/inbox/42', 200, 'index.html', words.previewWhyRoute),
      words.previewRequest('GET', '/missing.js', 404),
      words.previewRequest('GET', '/.hidden/note.txt', 404)
    ])
    expect(lines()).toContain('GET /inbox/42  200  index.html (the entry: no file at this path)')
    expect(lines()).toContain('GET /missing.js  404')
  })

  it('prints nothing for a request with --quiet, and the lines that say what it is', async () => {
    const started = await start(previewCopy(), ['--quiet'])
    const port = started.at?.port as number
    await ask(port, '/app.js')
    await ask(port, '/missing.js')
    expect(started.out).toHaveLength(3)
    expect(started.out[0]).toContain(`http://127.0.0.1:${String(port)}`)
  })

  it('writes the target as printable ASCII and cuts a long one, so no request can write to the terminal', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    const long = `/${'a'.repeat(9000)}`
    expect((await ask(port, long)).status).toBe(404)
    await ask(port, '/%1b%5b2Jx')
    await ask(port, `/${encodeURIComponent('é')}.js`)
    const lines = started.out.slice(3)
    expect(lines[0]).toBe(words.previewRequest('GET', long, 404))
    expect(lines[0]?.length).toBeLessThan(200)
    for (const line of lines) expect(line).toMatch(/^[ -~]*$/)
  })
})

describe('preview: what it answers', () => {
  it('serves the folder byte for byte, the manifest among its files, with a content type by extension and no caching', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    for (const [path, file, type] of [
      ['/app.js', 'app.js', 'text/javascript; charset=utf-8'],
      ['/.well-known/orivon.json', '.well-known/orivon.json', 'application/json; charset=utf-8'],
      ['/docs/a%20b.css', 'docs/a b.css', 'text/css; charset=utf-8'],
      ['/about/index.html', 'about/index.html', 'text/html; charset=utf-8']
    ] as const) {
      const reply = await ask(port, path)
      expect(reply.status, path).toBe(200)
      expect(reply.body.equals(bytesOf(root, 'site', file)), path).toBe(true)
      expect(reply.headers['content-type'], path).toBe(type)
      expect(reply.headers['content-length'], path).toBe(String(reply.body.length))
      expect(reply.headers['cache-control'], path).toBe('no-store')
    }
  })

  it('answers the root with the entry, and a route a navigation names with the entry, as the browser\'s own vectors say', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    const entry = bytesOf(root, 'site', 'index.html')
    expect((await ask(port, '/')).body.equals(entry)).toBe(true)
    expect((await ask(port, '/inbox/42', { headers: NAVIGATION })).body.equals(entry)).toBe(true)
    expect((await ask(port, '/docs/', { headers: NAVIGATION })).body.equals(entry)).toBe(true)
    expect((await ask(port, '/inbox/42')).status).toBe(404)
    expect((await ask(port, '/missing.js', { headers: NAVIGATION })).status).toBe(404)
    expect((await ask(port, '/docs/')).status).toBe(404)
  })

  it('leaves out what the bundle leaves out: a file under a dot folder and the ddoc, and answers a denied path with the reason in its body', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    for (const path of ['/.hidden/note.txt', '/.well-known/orivon-ddoc.json']) {
      const reply = await ask(port, path)
      expect(reply.status, path).toBe(404)
      expect(text(reply), path).toBe(words.previewDenied('not in the pinned asset set'))
    }
  })

  it('answers a path with a query as the path, and the root with a query as the root', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    expect((await ask(port, '/app.js?v=1')).body.equals(bytesOf(root, 'site', 'app.js'))).toBe(true)
    expect((await ask(port, '/?x=1')).body.equals(bytesOf(root, 'site', 'index.html'))).toBe(true)
    expect((await ask(port, '/inbox/42?x=1', { headers: NAVIGATION })).status).toBe(200)
    expect(started.out.at(-3)).toBe(words.previewRequest('GET', '/app.js?v=1', 200, 'app.js'))
  })

  it('answers a very long path with a refusal and goes on serving', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    expect((await ask(port, `/${'a'.repeat(12000)}.js`)).status).toBe(404)
    expect((await ask(port, '/app.js')).status).toBe(200)
  })

  it('moves the root to an entry in a folder, as the browser does, with the content type of the entry', async () => {
    const root = previewCopy()
    writeFileSync(join(root, 'site', '.well-known', 'orivon.json'), `${JSON.stringify({ orivonApiVersion: 0, id: 'com.example.preview', name: 'Preview vector', version: '1.0.0', entry: 'about/index.html', capabilities: {} })}\n`)
    const started = await start(root)
    const port = started.at?.port as number
    const reply = await ask(port, '/')
    expect(reply.status).toBe(302)
    expect(reply.headers['location']).toBe('/about/index.html')
    expect(reply.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(started.out.at(-1)).toBe(words.previewRequest('GET', '/', 302, 'about/index.html', words.previewWhyMoved))
  })

  it('answers each request with what the folder held when it started: a file added after is not answered, and one that vanished is a refusal', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    writeFileSync(join(root, 'site', 'later.js'), 'later\n')
    rmSync(join(root, 'site', 'app.js'))
    expect((await ask(port, '/later.js')).status).toBe(404)
    const gone = await ask(port, '/app.js')
    expect(gone.status).toBe(404)
    expect(text(gone)).toBe(words.previewDenied(words.previewGone))
    expect((await ask(port, '/')).status).toBe(200)
  })
})

describe('preview: the methods', () => {
  it('answers HEAD with the headers of the GET and no body', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    const got = await ask(port, '/app.js')
    const head = await ask(port, '/app.js', { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(head.body).toHaveLength(0)
    for (const name of ['content-type', 'content-length', 'cache-control']) expect(head.headers[name], name).toBe(got.headers[name])
    expect(started.out.at(-1)).toBe(words.previewRequest('HEAD', '/app.js', 200, 'app.js'))
  })

  it('answers every other method with 405 and the two it takes, and reads no body', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const reply = await ask(port, '/app.js', { method })
      expect(reply.status, method).toBe(405)
      expect(reply.headers['allow'], method).toBe('GET, HEAD')
      expect(reply.body, method).toHaveLength(0)
    }
    expect(started.out.at(-1)).toBe(words.previewRequest('OPTIONS', '/app.js', 405))
  })

  it('answers a request target that is not a path with 400', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    expect((await ask(port, 'http://127.0.0.1/app.js')).status).toBe(400)
    expect((await ask(port, '*')).status).toBe(400)
  })
})

describe('preview: a path never reaches a file outside the site folder', () => {
  const PATHS = [
    '/../secret.txt', '/./../secret.txt', '/a/../../secret.txt', '/site/../../secret.txt',
    '/%2e%2e/secret.txt', '/%2E%2E/secret.txt', '/%2e%2E/%2e%2e/secret.txt', '/.%2e/secret.txt', '/%2e./secret.txt',
    '/..%2fsecret.txt', '/%2e%2e%2fsecret.txt', '/..%252fsecret.txt',
    '/..\\secret.txt', '/..%5csecret.txt', '/%5c..%5csecret.txt', '/\\..\\secret.txt',
    '/%00', '/app.js%00', '/%00/../secret.txt', '//secret.txt', '/secret.txt', '/outside/index.html', '/../outside/index.html'
  ]

  it('serves the bytes of no file outside it for a plain or percent-encoded dot segment, a backslash, a null byte or an outside name', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    for (const path of PATHS) {
      const reply = await ask(port, path)
      expect(reply.body.includes(SECRET), path).toBe(false)
      expect([400, 404], path).toContain(reply.status)
    }
    for (const path of [join(root, 'secret.txt'), `${root}/secret.txt`, `${join(root, 'secret.txt')}%00.js`]) {
      expect((await ask(port, `/${path}`)).body.includes(SECRET), path).toBe(false)
    }
  })

  it('serves the bytes of no file outside it for a null byte or a bare line feed written into the request line as it is', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    for (const target of ['/app.js\u0000', '/..\u0000/secret.txt', '/../secret.txt\n']) {
      const answer = await raw(port, Buffer.from(`GET ${target} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`, 'latin1'))
      expect(answer.includes(SECRET), JSON.stringify(target)).toBe(false)
      expect(answer.toString('latin1').startsWith('HTTP/1.1 200'), JSON.stringify(target)).toBe(false)
    }
    expect((await ask(port, '/app.js')).status).toBe(200)
  })

  it('does not tidy a dot segment into the file it would name, as a URL parser would', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    for (const path of ['/x/../app.js', '/%2e%2e/app.js', '/%2E%2E/app.js', '/./app.js', '/about/../app.js']) expect((await ask(port, path)).status, path).toBe(404)
    expect((await ask(port, '/app.js')).status).toBe(200)
  })

  it('refuses to start while the folder holds a symbolic link, naming it, and listens nowhere', async () => {
    const root = previewCopy()
    try {
      symlinkSync(join(root, 'secret.txt'), join(root, 'site', 'link.txt'))
    } catch {
      return
    }
    const started = await start(root)
    expect(started.at).toBeUndefined()
    expect(await started.done).toBe(1)
    expect(started.out).toEqual([words.findingLine(problem('link.txt', words.walkSymlink))])
  })

  it('answers a file that became a link to another file of the folder with a refusal too, since the folder held no link when it was read', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    try {
      rmSync(join(root, 'site', 'app.js'))
      symlinkSync(join(root, 'site', 'index.html'), join(root, 'site', 'app.js'))
    } catch {
      return
    }
    const reply = await ask(port, '/app.js')
    expect(reply.status).toBe(404)
    expect(text(reply)).toBe(words.previewDenied(words.previewLinked))
  })

  it('answers a file that became a link to an outside file after it started, and a folder that did, with a refusal', async () => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    try {
      rmSync(join(root, 'site', 'app.js'))
      symlinkSync(join(root, 'secret.txt'), join(root, 'site', 'app.js'))
      rmSync(join(root, 'site', 'about'), { recursive: true })
      symlinkSync(join(root, 'outside'), join(root, 'site', 'about'))
    } catch {
      return
    }
    for (const path of ['/app.js', '/about/index.html']) {
      const reply = await ask(port, path)
      expect(reply.status, path).toBe(404)
      expect(reply.body.includes(SECRET), path).toBe(false)
    }
    expect(text(await ask(port, '/app.js'))).toBe(words.previewDenied(words.previewLinked))
    expect(text(await ask(port, '/about/index.html'))).toBe(words.previewDenied(words.previewOutside))
    expect((await ask(port, '/')).status).toBe(200)
  })
})

describe('preview: which folder, and when', () => {
  it('refuses a stale build before it opens a port, with the sentence the other commands print', async () => {
    const root = builtCopy()
    expect((await run(root, ENV, 'build')).code).toBe(0)
    writeFileSync(join(root, 'orivon.json'), `${JSON.stringify({ orivonApiVersion: 0, id: 'com.example.built', name: 'Changed', version: '1.0.0', entry: 'index.html', capabilities: {} })}\n`)
    const started = await start(root)
    expect(started.at).toBeUndefined()
    expect(await started.done).toBe(1)
    expect(started.out).toEqual((await run(root, {}, 'hash')).out)
    expect(started.out.join('\n')).toContain('orivon-sdk build')
  })

  it('refuses a project with a build that was never built, before it opens a port', async () => {
    const started = await start(builtCopy())
    expect(started.at).toBeUndefined()
    expect(await started.done).toBe(1)
    expect(started.out).toEqual([words.findingLine(problem('out/build.json', words.buildFirst))])
  })

  it('serves out/site for a project with a build, once it is built, and names that folder', async () => {
    const root = builtCopy()
    expect((await run(root, ENV, 'build')).code).toBe(0)
    const started = await start(root)
    const port = started.at?.port as number
    expect(started.out[0]).toBe(words.previewServing('out/site', `http://127.0.0.1:${String(port)}`, SYNCED))
    const reply = await ask(port, '/')
    expect(reply.status).toBe(200)
    expect(reply.body.equals(bytesOf(root, 'out', 'site', 'index.html'))).toBe(true)
  })

  it('serves the site folder of a project with no build as it is', async () => {
    const root = previewCopy()
    const started = await start(root, ['--config', join(root, 'orivon-sdk.json')])
    expect(started.out[0]).toContain('Serving site at ')
    expect((await ask(started.at?.port as number, '/')).status).toBe(200)
  })

  it('refuses a folder it cannot declare as a bundle, with what hash says, and listens nowhere', async () => {
    const root = previewCopy()
    rmSync(join(root, 'site', 'index.html'))
    const started = await start(root)
    expect(started.at).toBeUndefined()
    expect(await started.done).toBe(1)
    expect(started.out).toEqual((await run(root, {}, 'hash', '--check')).out)
  })
})

describe('preview: the port', () => {
  it('uses the one --port names, and 4781 when it is not given', async () => {
    expect(PREVIEW_PORT).toBe(4781)
    const port = await freePort()
    const started = await start(previewCopy(), ['--port', String(port)])
    expect(started.at?.port).toBe(port)
    expect(started.out[0]).toContain(`http://127.0.0.1:${String(port)} `)
  })

  it('names a port in use as the problem, ends with 1, and leaves nothing listening', async () => {
    const taken = createServer((socket) => { socket.end('taken') })
    await new Promise<void>((done) => { taken.listen(0, '127.0.0.1', () => { done() }) })
    const port = (taken.address() as { port: number }).port
    try {
      const started = await start(previewCopy(), ['--port', String(port)])
      expect(started.at).toBeUndefined()
      expect(await started.done).toBe(1)
      expect(started.out).toEqual([words.findingLine(problem('--port', words.previewPortInUse(port)))])
    } finally {
      await new Promise<void>((done) => { taken.close(() => { done() }) })
    }
    expect(await listens(port)).toBe(false)
  })

  it('takes a whole number from 1024 to 65535 and refuses anything else as a wrong command line', async () => {
    for (const port of ['80', '1023', '65536', 'abc', '4781.5', '-1', '0', '']) {
      const parsed = await start(previewCopy(), ['--port', port])
      expect(parsed.at, port).toBeUndefined()
      expect(await parsed.done, port).toBe(2)
      expect(parsed.err, port).toEqual([words.usageError(words.previewPortInvalid(port))])
      expect(parsed.out, port).toEqual([])
    }
  })

  it('closes what it listened on when it ends, so the port can be bound again at once', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    await ask(port, '/app.js')
    expect(await started.stop()).toBe(0)
    expect(await listens(port)).toBe(false)
    const again = createServer()
    await new Promise<void>((done, fail) => { again.on('error', fail); again.listen(port, '127.0.0.1', () => { done() }) })
    await new Promise<void>((done) => { again.close(() => { done() }) })
  })
})
