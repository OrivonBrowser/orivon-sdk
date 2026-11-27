// The entry page the browser tests of `@orivon/site` serve at a route (`packages/site/tests/browser/deep.test.ts`) is what `build` writes for
// that page, not a copy kept by hand. The browser server holds the gate and those tests only, never this package's source, so the pages are
// made here and kept beside them as `built-entry.html` and `built-entry-relative.html`: this test fails when `build` writes another page, and
// `ORIVON_WRITE_BROWSER_ENTRY=1` writes the files again.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'

const FOLDER = join(import.meta.dirname, '..', '..', 'site', 'tests', 'browser')
const FILES = { chosen: join(FOLDER, 'built-entry.html'), relative: join(FOLDER, 'built-entry-relative.html') }
/** A router's entry as a framework writes it: the site's own style sheet and script from the root, as Vite, Next.js, Nuxt and Astro write them. */
const SOURCE = [
  '<!doctype html>', '<html lang="en">', '<head>', '<meta charset="utf-8">', '<title>The Marker Site</title>', '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<link rel="stylesheet" href="/site.css">', '<script src="/site.js"></script>', '</head>', '<body>', '<h1>The Marker Site</h1>', '<p>Real content, shown only where the site runs.</p>', '</body>', '</html>', ''
].join('\n')
const OPTIONS = visitorOptions({ mode: 'page', address: 'mysite.eth' })

/** The entry as `build` writes it (`chosen`) and as the dev proxy and any page with relative files get it (`relative`). */
const made = (): { chosen: string, relative: string } => ({
  chosen: fitPage(SOURCE, 'index.html', OPTIONS).text,
  relative: fitPage(SOURCE, 'index.html', { ...OPTIONS, form: 'relative' }).text
})

describe('the entry the browser tests serve at a route', () => {
  it('is what build writes for it: the tags from the root where the page\'s own files are, and the relative form where asked', () => {
    const now = made()
    if (process.env['ORIVON_WRITE_BROWSER_ENTRY'] === '1') for (const kind of ['chosen', 'relative'] as const) writeFileSync(FILES[kind], now[kind])
    const kept = { chosen: readFileSync(FILES.chosen, 'utf8'), relative: readFileSync(FILES.relative, 'utf8') }
    expect(kept, 'run this test again with ORIVON_WRITE_BROWSER_ENTRY=1 to write the two files').toEqual(now)
    expect(now.chosen).toContain('<script src="/orivon-gate/core.js"></script><script src="/orivon-gate/gate.js" data-address="mysite.eth"></script>')
    expect(now.relative).toContain('<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js" data-address="mysite.eth"></script>')
  })
})
