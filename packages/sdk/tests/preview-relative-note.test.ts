// What `preview` says of a 404 under a route: a page answered at an address of more than one part (`/inbox/42`) that wrote its own files
// relative to itself asks for them below that address, where the site holds none, and shows nothing. Said once a run, after the line of
// the request that showed it, naming the file nearer the root the same request would have found. What it answers is not changed.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'
import { ENV, built, handBuilt, pagesBuilt, treeOf } from './build-support.ts'
import { run } from './bundle-support.ts'
import { NAVIGATION, ask, previewCopy, start, text } from './preview-support.ts'

const NOTE = words.previewRelativeFiles('app.js')

describe('preview, when a file is asked below a route that the site holds nearer the root', () => {
  it('says once, after the line of the request, what the 404 means and which file it would have found, however many such files are asked', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    await ask(port, '/inbox/42', { headers: NAVIGATION })
    await ask(port, '/inbox/app.js')
    await ask(port, '/inbox/42/app.js')
    await ask(port, '/inbox/docs/a%20b.css')
    expect(started.out.slice(3)).toEqual([
      words.previewRequest('GET', '/inbox/42', 200, 'index.html', words.previewWhyRoute),
      words.previewRequest('GET', '/inbox/app.js', 404),
      NOTE,
      words.previewRequest('GET', '/inbox/42/app.js', 404),
      words.previewRequest('GET', '/inbox/docs/a%20b.css', 404)
    ])
  })

  it('names the file as the site holds it, and the docs page that explains it, in the sentence', () => {
    expect(NOTE).toContain('app.js')
    expect(NOTE).toContain('docs/site-routing.md')
    expect(words.previewRelativeFiles('docs/a b.css')).toContain('/docs/a b.css')
    expect(NOTE).toMatch(/^[ -~]*$/)
  })

  it('answers what it always answered: 404 with the browser\'s own reason, and the same for a request that is not the first', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    const first = await ask(port, '/inbox/app.js')
    const second = await ask(port, '/inbox/app.js')
    expect(first.status).toBe(404)
    expect(text(first)).toMatch(/^Orivon: /)
    expect(second.status).toBe(404)
    expect(text(second)).toBe(text(first))
  })

  it('says it again in another run: once is once for each run', async () => {
    for (let run = 0; run < 2; run += 1) {
      const started = await start(previewCopy())
      const port = started.at?.port as number
      await ask(port, '/inbox/app.js')
      await ask(port, '/inbox/app.js')
      expect(started.out.filter((line) => line === NOTE), `run ${String(run)}`).toHaveLength(1)
      await started.stop()
    }
  })
})

describe('preview, when nothing says a page asked below a route', () => {
  it('says nothing for a site whose pages ask from the root: every file is found, whatever the address the entry is answered at', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    await ask(port, '/inbox/42', { headers: NAVIGATION })
    for (const path of ['/app.js', '/docs/a%20b.css']) await ask(port, path)
    expect(started.out.slice(3)).toEqual([
      words.previewRequest('GET', '/inbox/42', 200, 'index.html', words.previewWhyRoute),
      words.previewRequest('GET', '/app.js', 200, 'app.js'),
      words.previewRequest('GET', '/docs/a%20b.css', 200, 'docs/a b.css')
    ])
  })

  it('says nothing for a file the site holds nowhere, for a file below no folder, and for a page load that is refused', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    await ask(port, '/missing.js')
    await ask(port, '/inbox/missing.js')
    await ask(port, '/inbox/42/missing.css')
    await ask(port, '/inbox/app.js', { headers: NAVIGATION })
    await ask(port, '/.hidden/note.txt')
    expect(started.out.slice(3).filter((line) => !/^GET \S+  404$/.test(line))).toEqual([])
    expect(started.out.slice(3)).toHaveLength(5)
  })

  it('says nothing with --quiet, which prints no request', async () => {
    const started = await start(previewCopy(), ['--quiet'])
    const port = started.at?.port as number
    await ask(port, '/inbox/app.js')
    expect(started.out).toHaveLength(3)
  })
})

describe('preview, when the file asked below a route is one build wrote', () => {
  const MOVED = 'index.inline.0123456789ab.js'

  it('says that build wrote the file and names <base href="/">, and never tells the developer to rewrite a file that is not theirs', () => {
    const note = words.previewRelativeBuilt(MOVED)
    expect(note).toContain(MOVED)
    expect(note).toContain('build wrote it')
    expect(note).toContain('<base href="/"> as the first thing in <head>')
    expect(note).toContain('docs/site-routing.md')
    expect(note).toMatch(/^[ -~]*$/)
    expect(note).not.toContain('Write the page')
    expect(note).not.toBe(words.previewRelativeFiles(MOVED))
  })

  it('says it for the file a build moved a script into, once, in place of the note for the page\'s own files, in a project with a build', async () => {
    const { root } = await built()
    const moved = treeOf(root, 'out/site').map((file) => file.slice('out/site/'.length)).find((file) => /\.inline\.[0-9a-f]{12}\.js$/.test(file)) as string
    const started = await start(root)
    const port = started.at?.port as number
    await ask(port, `/inbox/${moved}`)
    await ask(port, '/inbox/assets/app.css')
    await ask(port, `/inbox/${moved}`)
    expect(started.out.slice(3)).toEqual([
      words.previewRequest('GET', `/inbox/${moved}`, 404),
      words.previewRelativeBuilt(moved),
      words.previewRequest('GET', '/inbox/assets/app.css', 404),
      words.previewRequest('GET', `/inbox/${moved}`, 404)
    ])
  })

  it('says it for the file that records a page\'s early events the same way: a file build wrote, never one of the page\'s own', async () => {
    const root = handBuilt({ 'index.html': '<!doctype html>\n<html>\n<head>\n<title>x</title>\n</head>\n<body><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" onerror="e()"></body>\n</html>\n' })
    expect((await run(root, ENV, 'build', '--no-run')).code).toBe(0)
    const recorder = treeOf(root, 'out/site').map((file) => file.slice('out/site/'.length)).find((file) => /\.recorder\.[0-9a-f]{12}\.js$/.test(file)) as string
    const started = await start(root)
    const port = started.at?.port as number
    await ask(port, `/inbox/${recorder}`)
    expect(started.out.slice(3)).toEqual([words.previewRequest('GET', `/inbox/${recorder}`, 404), words.previewRelativeBuilt(recorder)])
  })

  it('says it for a file of the visitor page the same way, in a project with a build', async () => {
    const { root } = await pagesBuilt()
    const started = await start(root)
    const port = started.at?.port as number
    await ask(port, '/inbox/orivon-gate/core.js')
    await ask(port, '/inbox/orivon-gate/gate.js')
    expect(started.out.slice(3)).toEqual([
      words.previewRequest('GET', '/inbox/orivon-gate/core.js', 404),
      words.previewRelativeBuilt('orivon-gate/core.js'),
      words.previewRequest('GET', '/inbox/orivon-gate/gate.js', 404)
    ])
  })

  it.each([[MOVED, '/inbox/' + MOVED], ['orivon-gate/core.js', '/inbox/orivon-gate/core.js'], ['orivon-gate/gate.js', '/inbox/orivon-gate/gate.js']])('says the note for a page\'s own files for %s, in a project with no build: the developer wrote it', async (file, target) => {
    const root = previewCopy()
    mkdirSync(join(root, 'site', 'orivon-gate'), { recursive: true })
    writeFileSync(join(root, 'site', MOVED), 'go()')
    writeFileSync(join(root, 'site', 'orivon-gate', 'core.js'), 'gate()')
    writeFileSync(join(root, 'site', 'orivon-gate', 'gate.js'), 'gate()')
    const started = await start(root)
    const port = started.at?.port as number
    await ask(port, target)
    await ask(port, '/inbox/app.js')
    await ask(port, target)
    expect(started.out.slice(3)).toEqual([
      words.previewRequest('GET', target, 404),
      words.previewRelativeFiles(file),
      words.previewRequest('GET', '/inbox/app.js', 404),
      words.previewRequest('GET', target, 404)
    ])
    expect(started.out.join('\n')).not.toContain('build wrote it')
  })

  it('says the note for a page\'s own file when that is the first asked, and nothing of the built files after it', async () => {
    const { root } = await built()
    const moved = treeOf(root, 'out/site').map((file) => file.slice('out/site/'.length)).find((file) => /\.inline\.[0-9a-f]{12}\.js$/.test(file)) as string
    const started = await start(root)
    const port = started.at?.port as number
    await ask(port, '/inbox/favicon.svg')
    await ask(port, `/inbox/${moved}`)
    expect(started.out.slice(3)).toEqual([
      words.previewRequest('GET', '/inbox/favicon.svg', 404),
      words.previewRelativeFiles('favicon.svg'),
      words.previewRequest('GET', `/inbox/${moved}`, 404)
    ])
  })
})
