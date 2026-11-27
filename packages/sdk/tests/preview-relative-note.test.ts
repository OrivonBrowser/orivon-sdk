// What `preview` says of a 404 under a route: a page answered at an address of more than one part (`/inbox/42`) that wrote its own files
// relative to itself asks for them below that address, where the site holds none, and shows nothing. Said once a run, after the line of
// the request that showed it, naming the file nearer the root the same request would have found. What it answers is not changed.
import { describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'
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
