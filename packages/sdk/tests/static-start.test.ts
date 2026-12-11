// The static adapter's `start`: the pages served on loopback as an installed site is answered, each with the tag of a reload
// script that is never written to disk, a stream that says when a file changed, and the next answer made from the new bytes.
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { staticAdapter } from '../src/adapters/static.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { PAGES, contextOf, projectOf } from './own-bundler-support.ts'
import { saveByRename, within } from './save-by-rename.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const RELOAD_TAG = '<script src="/orivon-start/reload.js"></script>'

/** The stream of the server at `upstream`, one line at a time. */
async function eventsOf (upstream: string): Promise<{ type: string | null, next: () => Promise<string>, close: () => void }> {
  const controller = new AbortController()
  const response = await fetch(`${upstream}/orivon-start/events`, { signal: controller.signal })
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  return {
    type: response.headers.get('content-type'),
    async next () {
      for (;;) {
        const end = buffer.indexOf('\n\n')
        if (end !== -1) {
          const line = buffer.slice(0, end)
          buffer = buffer.slice(end + 2)
          return line
        }
        const { value, done } = await reader.read()
        if (done) throw new Error('the stream ended')
        buffer += decoder.decode(value, { stream: true })
      }
    },
    close: () => { controller.abort() }
  }
}

/** A request that names `host`, which `fetch` does not let a caller write. */
const asked = (upstream: string, host: string): Promise<{ status: number, body: string }> => new Promise((done, failed) => {
  const { port } = new URL(upstream)
  request({ host: '127.0.0.1', port, path: '/index.html', headers: { host } }, (res) => {
    let body = ''
    res.setEncoding('utf8').on('data', (chunk: string) => { body += chunk }).on('end', () => { done({ status: res.statusCode ?? 0, body }) })
  }).on('error', failed).end()
})

describe('the static adapter starts', () => {
  let project: Project
  let upstream: string
  let close: () => Promise<void>
  const lines: string[] = []
  const text = async (path: string, headers: Record<string, string> = {}): Promise<string> => (await fetch(`${upstream}${path}`, { headers })).text()
  const bundleOf = (page: string): string => /src="(index\.script1\.[0-9a-f]{8}\.js)"/.exec(page)?.[1] ?? 'none'

  beforeAll(async () => {
    project = projectOf(PAGES)
    const running = await staticAdapter.start(contextOf(project, 'start', lines))
    upstream = running.upstream
    close = running.close
  })

  afterAll(async () => {
    await close()
  })

  it('a server on loopback that answers the pages as an installed site is answered, each with the reload script ahead of its code', async () => {
    expect(upstream).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    const page = await text('/index.html')
    const head = page.split('\n')
    expect(head.indexOf(RELOAD_TAG), 'on a line of its own, ahead of the first thing that loads code').toBe(head.indexOf('<link rel="stylesheet" href="style.css">') - 1)
    expect(page.split(RELOAD_TAG)).toHaveLength(2)
    expect(page).toContain('<h1>Notes</h1>')
    expect(page).toMatch(/<script src="js\/app\.[0-9a-f]{8}\.js" defer><\/script>/)
    expect(page, 'no script is written in the page').not.toMatch(/<script[^>]*>[^<]/)
    expect(await text('/', { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', accept: 'text/html' })).toBe(page)
    expect(await text(`/${bundleOf(page)}`)).toContain('// node_modules/@orivon/shim/src/shim/fs/promises.ts')
    expect(await text('/style.css')).toBe(PAGES['style.css'])
    expect((await fetch(`${upstream}/no-such-file.js`)).status).toBe(404)
    expect((await fetch(`${upstream}/index.html`, { method: 'POST' })).status).toBe(405)

    const moved = /src="\.\/(index\.inline\.[0-9a-f]{12}\.js)"/.exec(page)?.[1] ?? 'none'
    expect(await text(`/${moved}`), 'what fitting the page moved into a file is answered').toContain('document.body.dataset.ready = \'yes\'')
  })

  it('answers the reload script and its stream from memory: neither is a file of the folder it serves, and the stream is server-sent events', async () => {
    const script = await fetch(`${upstream}/orivon-start/reload.js`)
    expect(script.headers.get('content-type')).toBe('text/javascript; charset=utf-8')
    expect(await script.text()).toContain('new EventSource(new URL(\'events\', document.currentScript.src))')
    const served = join(project.stateDir, 'start')
    expect(existsSync(join(served, 'index.html'))).toBe(true)
    expect(existsSync(join(served, 'orivon-start'))).toBe(false)
    expect(readdirSync(served).some((name) => name.includes('.inline.'))).toBe(false)
    const events = await eventsOf(upstream)
    expect(events.type).toBe('text/event-stream')
    expect(await events.next()).toMatch(/^data: \S+$/)
    events.close()
  })

  it('refuses a request addressed to another name, and says so once', async () => {
    const refused = await asked(upstream, 'pages.example')
    expect(refused).toEqual({ status: 403, body: words.staticForeignHost('pages.example') })
    await asked(upstream, 'pages.example')
    expect(lines.filter((line) => line === words.staticForeignHost('pages.example'))).toHaveLength(1)
    expect((await asked(upstream, `localhost:${new URL(upstream).port}`)).status).toBe(200)
  })

  it('tells the stream when a page is edited, and the next answer holds the new bytes; the same for a file a bundle was made from', async () => {
    const events = await eventsOf(upstream)
    try {
      const made = await events.next()
      const before = await text('/index.html')
      writeFileSync(join(project.dir, 'index.html'), PAGES['index.html'].replace('<h1>Notes</h1>', '<h1>Edited notes</h1>'))
      const edited = await events.next()
      expect(edited).toMatch(/^data: \S+$/)
      expect(edited).not.toBe(made)
      const after = await text('/index.html')
      expect(after).toContain('<h1>Edited notes</h1>')
      expect(after).toContain(RELOAD_TAG)
      expect(bundleOf(after), 'the bundle of a script that did not change is the same file').toBe(bundleOf(before))
      expect(lines.some((line) => /^\d+ files? of the site changed: the open pages reload$/.test(line))).toBe(true)

      writeFileSync(join(project.dir, 'lib/label.js'), 'export const label = (text) => `Edited label: ${text}`\n')
      expect(await events.next()).not.toBe(edited)
      const rebuilt = await text('/index.html')
      expect(bundleOf(rebuilt)).not.toBe(bundleOf(before))
      expect(await text(`/${bundleOf(rebuilt)}`)).toContain('Edited label: ')
      expect((await fetch(`${upstream}/${bundleOf(before)}`)).status, 'the bundle no page loads any more is gone').toBe(404)

      writeFileSync(join(project.dir, 'node_modules/left/index.js'), 'module.exports = 2\n')
      writeFileSync(join(project.dir, 'style.css'), 'body { margin: 1px }\n')
      await events.next()
      expect(await text('/style.css')).toBe('body { margin: 1px }\n')
    } finally {
      events.close()
    }
  })

  it('tells the stream when a page is saved by rename, as `sed -i` and editors that save safely do, and again at the edit written in place after it', async () => {
    const events = await eventsOf(upstream)
    try {
      const made = await events.next()
      saveByRename(join(project.dir, 'index.html'), PAGES['index.html'].replace('<h1>Notes</h1>', '<h1>Saved by rename</h1>'))
      const renamed = await within(events.next(), 'the page saved by rename')
      expect(renamed).not.toBe(made)
      expect(await text('/index.html')).toContain('<h1>Saved by rename</h1>')
      writeFileSync(join(project.dir, 'index.html'), PAGES['index.html'].replace('<h1>Notes</h1>', '<h1>Written in place</h1>'))
      expect(await within(events.next(), 'the edit written in place after it')).not.toBe(renamed)
      expect(await text('/index.html')).toContain('<h1>Written in place</h1>')
    } finally {
      events.close()
    }
  })

  it('stops listening when it is closed', async () => {
    const other = await staticAdapter.start(contextOf(projectOf(PAGES), 'start'))
    expect((await fetch(`${other.upstream}/style.css`)).status).toBe(200)
    await other.close()
    await expect(fetch(`${other.upstream}/style.css`)).rejects.toThrow()
  })
})
