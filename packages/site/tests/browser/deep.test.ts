import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { fact, inBrowsers } from './driver.ts'
import { drawn, pause, press, ran } from './view.ts'

// A built entry answered at an address of more than one part, as a router's route is. The visitor page's two tags written from the root find
// their files there and hold the site; the same tags written relative to the page ask below the route, find nothing, and the site starts
// unheld. The entries are the pages `build` writes (`built-entry.html`, for a page whose own style sheet and script are from the root, so the
// form is the one `build` chooses for it; `built-entry-relative.html`, the same page in the relative form), made by `fitPage` and kept beside
// this file by `packages/sdk/tests/site-browser-entry.test.ts`, which fails when `build` writes another page: the browser server holds the
// gate and these tests only, never the SDK's source. The harness serves the gate under `orivon/gate/`, so each page is read with that folder
// name in place of `orivon-gate/`, whatever form its addresses have.

const ROUTES = ['inbox/42', 'a/b/c/d']

const built = (file: string): string => readFileSync(join(import.meta.dirname, file), 'utf8').replaceAll('orivon-gate/', 'orivon/gate/')
/** The entry `build` writes for a page whose own files are from the root: the tags and the link to the manifest from the root, as `build` chooses. */
const CHOSEN = built('built-entry.html')
/** The same page with every address of the SDK's relative to the page, as `build` writes them for a page with relative files. */
const RELATIVE = built('built-entry-relative.html')
const FROM_ROOT = '<script src="/orivon/gate/core.js"></script><script src="/orivon/gate/gate.js" data-address="mysite.eth"></script>'

const pathsOf = (requests: string[]): string[] => requests.filter((address) => /^https?:/.test(address)).map((address) => new URL(address).pathname)
/** The requests made below the first folder of a route: the route itself is the document, and nothing else may be asked there. */
const below = (requests: string[], route: string): string[] => pathsOf(requests).filter((path) => path.startsWith(`/${route.split('/')[0] as string}/`))
const started = (): boolean => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined

inBrowsers('an entry answered at a route', (run, engine) => {
  it('is written from the root by build for a page whose own files are, and relative in the other form', () => {
    expect(CHOSEN, 'build wrote the visitor page relative for a page whose style sheet and script are from the root').toContain(FROM_ROOT)
    expect(RELATIVE).not.toContain('src="/orivon/gate/')
    expect(RELATIVE).toContain('src="orivon/gate/core.js"')
  })

  it.each(ROUTES)('holds the site at /%s when its tags are written from the root, asks for no file below the route, and starts the site after Continue', async (route) => {
    await run({ site: { html: CHOSEN } }, async (visit) => {
      await visit.open(route)
      await drawn(visit.page)
      await visit.page.waitForLoadState('load')
      await pause(400)
      expect(await ran(visit.page)).toBeUndefined()
      expect(below(visit.requests, route)).toEqual([`/${route}`])
      for (const file of ['core.js', 'gate.js', 'gate.css']) expect(pathsOf(visit.requests), file).toContain(`/orivon/gate/${file}`)
      expect(visit.errors).toEqual([])
      await press(visit.page, 'continue')
      await visit.page.waitForFunction(started)
      expect(await ran(visit.page)).toEqual(['external'])
    })
  })

  it('does not hold the site at /inbox/42 when its tags are written relative to the page: they are asked for below the route, the site holds none, and the site starts', async () => {
    await run({ site: { html: RELATIVE } }, async (visit) => {
      await visit.open('inbox/42')
      await visit.page.waitForFunction(started)
      await pause(400)
      expect(pathsOf(visit.requests)).toContain('/inbox/orivon/gate/core.js')
      expect(await visit.page.evaluate(() => document.querySelector('orivon-gate') !== null)).toBe(false)
      expect(await ran(visit.page)).toEqual(['external'])
    })
  })

  it('leaves a page with tags from the root alone where the host answers the entry for every path with no file, a gateway that rewrites: no file is asked below the route', async () => {
    await run({ site: { html: CHOSEN, rewrite: true } }, async (visit) => {
      await visit.open('inbox/42')
      await drawn(visit.page)
      await visit.page.waitForLoadState('load')
      await pause(400)
      expect(await ran(visit.page)).toBeUndefined()
      expect(below(visit.requests, 'inbox/42')).toEqual(['/inbox/42'])
      expect(visit.errors).toEqual([])
      // The host does rewrite: the entry's bytes, typed as the script the path names, for a file it lacks.
      expect(await visit.page.evaluate(async () => {
        const answer = await fetch('/inbox/orivon-gate/core.js')
        return { status: answer.status, type: answer.headers.get('content-type'), start: (await answer.text()).slice(0, 15) }
      })).toEqual({ status: 200, type: 'text/javascript', start: '<!doctype html>' })
    })
  })

  it('reads the entry as the gate\'s script where the tags are relative and the host rewrites, so no visitor page is drawn and the site starts', async () => {
    await run({ site: { html: RELATIVE, rewrite: true } }, async (visit) => {
      await visit.open('inbox/42')
      await visit.page.waitForFunction(started)
      await pause(400)
      expect(pathsOf(visit.requests)).toContain('/inbox/orivon/gate/core.js')
      expect(await visit.page.evaluate(() => document.querySelector('orivon-gate') !== null)).toBe(false)
      expect(await ran(visit.page)).toEqual(['external'])
      fact(engine, 'errors of the entry read as a script, tags relative, at /inbox/42', visit.errors)
    })
  })
})
