// What the proxy logs reaches a developer's terminal, and neither a request nor a dev server's answer is the developer's own words:
// every line the proxy logs shows a character that is not printable ASCII as its code point, and names a path as the request wrote it,
// so a request cannot write an escape sequence there. (What a page of another site can make a line say is in dev-proxy-findings.test.ts.)
import { describe, expect, it } from 'vitest'
import { warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { ask, DOCUMENT, exchange, fake, front, open } from './dev-proxy-support.ts'
import { siteProject, start } from './dev-site-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
const PRINTABLE = /^[\x20-\x7e]*$/
/** A page that gets one finding whatever its path is: an inline import map. */
const IMPORT_MAP = '<!doctype html><html><head><script type="importmap">{"imports":{}}</script></head><body></body></html>'

/** What the terminal is sent for each line the proxy logs: the line and a newline, so no byte below 0x20 may be in the line. */
const printable = (lines: readonly string[]): void => {
  expect(lines.length).toBeGreaterThan(0)
  for (const line of lines) expect(line, JSON.stringify(line)).toMatch(PRINTABLE)
}

describe('what the proxy logs about a request', () => {
  it('names the path of a page as the request wrote it: an escape sequence, bell, carriage return or line feed the request wrote as escapes stays escaped in a line', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(IMPORT_MAP) })
    const got = await ask(proxy.port, '/%1b]52;c;QUJD%07%0d%0afake/', { headers: DOCUMENT })
    expect(got.status).toBe(200)
    printable(lines)
    expect(lines).toEqual([words.findingLine(warning('/%1b]52;c;QUJD%07%0d%0afake/', words.devProxyNotAPage))])
  })

  it('names the path of a fitted page the same way for the controls above U+009F that no file is named without either: a C1 control stays escaped in the line of a finding', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(IMPORT_MAP) })
    const got = await ask(proxy.port, '/%C2%9B]52;c;QUJD%C2%85fake/', { headers: DOCUMENT })
    expect(got.status).toBe(200)
    expect(got.text()).toContain('rel="orivon-manifest"')
    printable(lines)
    expect(lines).toEqual([words.findingLine(warning('/%C2%9B]52;c;QUJD%C2%85fake/', words.pageImportMap(1)))])
  })

  it('names the path of a page that is sent as it came the same way', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, { ...HTML, 'content-encoding': 'gzip' }).end('not gzip at all') })
    await ask(proxy.port, '/%1b%5b2J%0aX', { headers: DOCUMENT })
    printable(lines)
    expect(lines).toEqual([words.findingLine(warning('/%1b%5b2J%0aX', words.devProxyNotAPage))])
  })

  it('names the path of a page whose compression cannot be decoded the same way, for a path a page can have', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, { ...HTML, 'content-encoding': 'gzip' }).end('not gzip at all') })
    await ask(proxy.port, '/%C2%9B2J%C2%85X', { headers: DOCUMENT })
    printable(lines)
    expect(lines).toEqual([words.findingLine(warning('/%C2%9B2J%C2%85X', words.devProxyDecodeFailed('gzip')))])
  })

  it('shows what a page quotes of itself the same way: the address of its <base>', async () => {
    const page = '<!doctype html><html><head><base href="https://cdn.example/\x9b2J\x7f/"></head><body></body></html>'
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(page) })
    await ask(proxy.port, '/', { headers: DOCUMENT })
    printable(lines)
    expect(lines.join('\n')).toContain('<base href="https://cdn.example/<U+009B>2J<U+007F>/">')
  })

  it('shows a Host or an Origin the request names the same way', async () => {
    const { proxy, dev, lines } = await front((req, res) => { res.end('x') })
    const reply = await exchange(proxy.port, 'GET / HTTP/1.1\r\nHost: evil\x9b2J.example\r\nConnection: close\r\n\r\n')
    expect(reply).toMatch(/^HTTP\/1\.1 403 /)
    const refused = await open(proxy.port, '/', { Origin: 'http://evil\x9b2J.example' })
    expect('socket' in refused).toBe(false)
    expect(dev.seen).toEqual([])
    printable(lines)
    expect(lines).toHaveLength(2)
    for (const line of lines) expect(line).toContain('<U+009B>2J.example')
  })

  it('shows the compression a dev server names the same way', async () => {
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, { ...HTML, 'content-encoding': 'x\x9b2J' }).end('<html></html>') })
    await ask(proxy.port, '/', { headers: DOCUMENT })
    printable(lines)
    expect(lines).toEqual([words.findingLine(warning('/', words.devProxyEncodingUnknown('x<U+009B>2j')))])
  })
})

describe('what `dev` prints', () => {
  it('is, for the path of a request, a line with no byte below 0x20 but its newline', async () => {
    const server = await fake((req, res) => { res.writeHead(200, HTML).end(IMPORT_MAP) })
    const started = await start(siteProject({ command: 'unused', url: `http://127.0.0.1:${String(server.port)}` }), ['--no-run'])
    const got = await ask(started.port as number, '/%1b]52;c;QUJD%07%0d%0afake/', { headers: DOCUMENT })
    expect(got.status).toBe(200)
    const said = await started.line((line) => line.includes('QUJD'))
    expect(`${said}\n`).toMatch(/^[\x20-\x7e]*\n$/)
    expect(said).toContain('warning /%1b]52;c;QUJD%07%0d%0afake/: ')
    for (const line of started.out) expect(`${line}\n`, line).toMatch(/^[\x20-\x7e]*\n$/)
    await started.stop()
  })
})
