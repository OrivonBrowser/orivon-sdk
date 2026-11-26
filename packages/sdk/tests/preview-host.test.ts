// `preview` answers a request addressed to 127.0.0.1, localhost or [::1] and no other: its folder is a site that is not published
// yet, and a page of another site whose name has been pointed at this computer must not read it through the server.
import { describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'
import { SECRET, ask, bytesOf, previewCopy, raw, start, text } from './preview-support.ts'

const FOREIGN = ['evil.example', 'evil.example:4781', '127.0.0.2', '0.0.0.0', 'localhost.', '[::ffff:127.0.0.1]', 'localhost, evil.example']

describe('preview: who may ask', () => {
  it.each(['127.0.0.1', 'localhost', 'LocalHost', '[::1]'])('answers a request addressed to %s, with or without the port', async (name) => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    for (const host of [name, `${name}:${String(port)}`]) {
      const reply = await ask(port, '/app.js', { headers: { host } })
      expect(reply.status, host).toBe(200)
      expect(reply.body.equals(bytesOf(root, 'site', 'app.js'))).toBe(true)
    }
    await started.stop()
  })

  it.each(FOREIGN)('refuses a request addressed to %s with the sentence, and not one byte of a file', async (host) => {
    const root = previewCopy()
    const started = await start(root)
    const port = started.at?.port as number
    for (const path of ['/', '/app.js', '/.well-known/orivon.json', '/missing.js', '/docs/a%20b.css']) {
      const reply = await ask(port, path, { headers: { host } })
      expect(reply.status, path).toBe(403)
      expect(text(reply), path).toBe(words.previewForeignHost(host))
      expect(reply.headers['content-type']).toBe('text/plain; charset=utf-8')
      expect(reply.headers['cache-control']).toBe('no-store')
      expect(reply.body.includes(bytesOf(root, 'site', 'app.js')), path).toBe(false)
    }
    expect((await ask(port, '/app.js', { method: 'HEAD', headers: { host } })).body).toHaveLength(0)
    expect((await ask(port, '/app.js', { method: 'POST', headers: { host } })).status).toBe(403)
    await started.stop()
  })

  it('refuses before it decides anything else: a foreign host never learns that a path is missing or a method is not taken', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    expect((await ask(port, '/../secret.txt', { headers: { host: 'evil.example' } })).status).toBe(403)
    expect(text(await ask(port, '/', { headers: { host: 'evil.example' } }))).not.toContain(SECRET)
    await started.stop()
  })

  it('refuses a request that names no host, and one that names two, as the proxy to a dev server does', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    const none = (await raw(port, Buffer.from('GET /app.js HTTP/1.0\r\n\r\n'))).toString('latin1')
    expect(none).toContain('403')
    expect(none).toContain(words.previewNoHost)
    expect(none).not.toContain('textContent')
    const two = (await raw(port, Buffer.from(`GET /app.js HTTP/1.1\r\nHost: 127.0.0.1\r\nHost: evil.example\r\n\r\n`))).toString('latin1')
    expect(two).toContain('403')
    expect(two).toContain(words.previewForeignHost('127.0.0.1, evil.example'))
    await started.stop()
  })

  it('prints a line for the refusal that names the status and why, and keeps the request target as written', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    await ask(port, '/app.js', { headers: { host: 'evil.example' } })
    expect(started.out.at(-1)).toBe(words.previewRequest('GET', '/app.js', 403, undefined, words.previewForeignHost('evil.example')))
    await started.stop()
  })

  it('still decides a path from the request target as written, once the host is one it answers', async () => {
    const started = await start(previewCopy())
    const port = started.at?.port as number
    expect((await ask(port, '/%2e%2e/secret.txt', { headers: { host: 'localhost' } })).status).toBe(404)
    await started.stop()
  })
})
