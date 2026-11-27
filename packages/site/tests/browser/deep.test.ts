import { expect, it } from 'vitest'
import { fact, inBrowsers } from './driver.ts'
import { drawn, pause, press, ran } from './view.ts'

// A built entry answered at an address of more than one part, as a router's route is. The visitor page's two tags written from the root find
// their files there and hold the site; the same tags written relative to the page ask below the route, find nothing, and the site starts
// unheld. The harness serves the gate under `orivon/gate/`, so these are the two forms `build` writes, in the harness's folder name. The tags are
// literal here: the browser server holds the gate and these tests only, never the SDK's source.

const ADDRESS = 'data-address="mysite.eth"'
const ROUTES = ['inbox/42', 'a/b/c/d']

const tags = (prefix: string): string => `<script src="${prefix}orivon/gate/core.js"></script>\n<script src="${prefix}orivon/gate/gate.js" ${ADDRESS}></script>`
/** The entry of a built site: the tags in the form `prefix` makes, ahead of the site's own script and style sheet, which are written from the root. */
const entry = (prefix: string): string => [
  '<!doctype html>', '<html lang="en">', '<head>', '<meta charset="utf-8">', '<title>The Marker Site</title>', '<meta name="viewport" content="width=device-width, initial-scale=1">',
  tags(prefix), '<link rel="stylesheet" href="/site.css">', '<script src="/site.js"></script>', '</head>', '<body>', '<h1>The Marker Site</h1>', '<p>Real content, shown only where the site runs.</p>', '</body>', '</html>', ''
].join('\n')

const pathsOf = (requests: string[]): string[] => requests.filter((address) => /^https?:/.test(address)).map((address) => new URL(address).pathname)
/** The requests made below the first folder of a route: the route itself is the document, and nothing else may be asked there. */
const below = (requests: string[], route: string): string[] => pathsOf(requests).filter((path) => path.startsWith(`/${route.split('/')[0] as string}/`))
const started = (): boolean => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined

inBrowsers('an entry answered at a route', (run, engine) => {
  it.each(ROUTES)('holds the site at /%s when its tags are written from the root, asks for no file below the route, and starts the site after Continue', async (route) => {
    await run({ site: { html: entry('/') } }, async (visit) => {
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
    await run({ site: { html: entry('') } }, async (visit) => {
      await visit.open('inbox/42')
      await visit.page.waitForFunction(started)
      await pause(400)
      expect(pathsOf(visit.requests)).toContain('/inbox/orivon/gate/core.js')
      expect(await visit.page.evaluate(() => document.querySelector('orivon-gate') !== null)).toBe(false)
      expect(await ran(visit.page)).toEqual(['external'])
    })
  })

  it('leaves a page with tags from the root alone where the host answers the entry for every path with no file, a gateway that rewrites: no file is asked below the route', async () => {
    await run({ site: { html: entry('/'), rewrite: true } }, async (visit) => {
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
    await run({ site: { html: entry(''), rewrite: true } }, async (visit) => {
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
