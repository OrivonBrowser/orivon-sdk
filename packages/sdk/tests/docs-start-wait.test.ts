// What docs/site-dev.md, docs/site-start.md and docs/visitor-page.md say of a site that waits for its permissions under `start`, held to the
// page the proxy makes (`waitingPage`), to the tags `build` writes for the same site (`visitorTags`) and to the lines `start` says.
import { describe, expect, it } from 'vitest'
import { VISITOR_FILES, VISITOR_FOLDER, visitorTags } from '../src/bundle/visitor.ts'
import { waitingPage } from '../src/dev/proxy-fit.ts'
import { WAIT_EVENTS, WAIT_SCRIPT } from '../src/dev/proxy-reload.ts'
import * as words from '../src/words.ts'
import { anchorsOf, read } from '../../../scripts/docs-site-support.ts'

const PAGE = '<!doctype html><html><head><title>t</title><script src="main.js"></script></head><body><p>hi</p></body></html>'
const TAGS = '<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js" data-wait="grant"></script>'

describe('a site that waits for its permissions, under `start` as under `build`', () => {
  it('has the proxy place the two tags `build` writes, the second marked data-wait, ahead of the first script of each page it serves', async () => {
    expect(visitorTags('', { mode: 'page', wait: true }, 'relative')).toBe(TAGS)
    const held = waitingPage(PAGE, 'index.html', { mode: 'page' })
    expect(held?.text).toContain(TAGS)
    expect(held?.text.indexOf(TAGS)).toBeLessThan(held?.text.indexOf('main.js') ?? 0)
    expect(waitingPage(PAGE, 'index.html', { mode: 'card' })?.text).toContain('data-mode="card" data-wait="grant"')
    expect(await read('docs/visitor-page.md')).toContain('`build` adds `data-wait="grant"` to the second tag, and `start` places the two tags so marked in each page it serves')
  })

  it('says on the page of the dev server that the proxy makes each page of such a site wait as `build` does, and the heading it links is there', async () => {
    expect(await read('docs/site-dev.md')).toContain('fits each HTML page as `build` does, makes each page of a site that waits for its permissions wait as `build` does ([the visitor page](visitor-page.md#in-orivon-before-the-grant)), and passes the rest through, the hot-reload socket included')
    expect(anchorsOf(await read('docs/visitor-page.md'))).toContain('in-orivon-before-the-grant')
  })

  it('says the proxy answers the seven files of the visitor page once a page went out with its tags, and the script and the stream of a waiting page, as the proxy tests hold', async () => {
    expect(VISITOR_FILES).toHaveLength(7)
    expect(VISITOR_FOLDER).toBe('orivon-gate')
    expect(await read('docs/site-dev.md')).toContain("Once a page has gone out with the visitor page's tags, the proxy answers the seven files of `orivon-gate/` itself, and for a site that waits the script and the stream a waiting page loads again by (`orivon-start/wait/reload.js` and `orivon-start/wait/events`; the stream is not opened for a page of another site).")
    const held = await read('packages/sdk/tests/start-wait.test.ts')
    expect(held).toContain('for (const name of VISITOR_FILES) expect(Buffer.from(await (await fetch(`${run.base}/orivon-gate/${name}`)).arrayBuffer()).equals(visitorBytes(name)), name).toBe(true)')
    expect(held).toContain("expect((await fetch(`${run.base}/orivon-gate/gate.js`)).status).toBe(404)")
    expect(await read('packages/sdk/tests/dev-proxy-wait.test.ts')).toContain('no stream to a page of another site')
  })

  it('says on the page of a project started through its framework that a line tells when an edit makes the site wait or ends that, and that a page that waits loads again', async () => {
    expect(await read('docs/site-start.md')).toContain('A line says when the edit makes the site wait for its permissions or ends that, and a page that waits loads again when the manifest changed.')
    expect(words.startWaits).toContain('the site now waits for its permissions')
    expect(words.startWaitsNoMore).toContain('the site no longer waits for its permissions')
    expect(WAIT_SCRIPT).toBe('orivon-start/wait/reload.js')
    expect(WAIT_EVENTS).toBe('orivon-start/wait/events')
  })
})
