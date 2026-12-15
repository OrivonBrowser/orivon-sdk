// A `fetch` whose address a function of the same file returns: read where every `return` of the function writes an address,
// and a warning that names the line where one does not. A call of a function that is not the file's own stays unread, as a
// `fetch` of a variable is: a page's own relative address is the common case.
import { describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import * as words from '../src/words.ts'
import { projectOf } from './adapter-support.ts'

/** The rows and the warnings detection gives a page whose one script is `main.js`, as `permission value file:line` and `kind file:line`. */
async function read (main: string): Promise<{ rows: string[], warnings: string[] }> {
  const found = await detect(projectOf({
    'orivon.json': '{ "framework": "html" }\n',
    'package.json': '{ "name": "acme-notes", "version": "1.0.0" }\n',
    'index.html': '<!doctype html>\n<html><body><script type="module" src="./main.js"></script></body></html>\n',
    'main.js': main
  }))
  return {
    rows: found.rows.map((row) => `${row.permission} ${row.value ?? ''} ${row.file}:${String(row.line)}`),
    warnings: found.warnings.map((warning) => `${warning.kind} ${warning.file}:${String(warning.line)}`)
  }
}

describe('a fetch whose address comes back from a function of the same file', () => {
  it('is read when the function returns a constant of the file, through await and through an arrow', async () => {
    const found = await read([
      "const FEED = 'https://news.example.org/feed.json'",
      'async function feedUrl () { return FEED }',
      'const body = await (await fetch(await feedUrl())).text()',
      "const later = () => 'https://later.example.org:8443/v1'",
      'fetch(later())',
      ''
    ].join('\n'))
    expect(found.rows).toEqual(['net.https.connect news.example.org:443 main.js:3', 'net.https.connect later.example.org:8443 main.js:5'])
    expect(found.warnings).toEqual([])
  })

  it('is read for each address the function may return, and for the start of one it builds', async () => {
    const found = await read([
      'function endpoint (kind) {',
      "  if (kind === 'a') return 'https://a.example.org/x'",
      "  if (kind === 'b') return `https://b.example.org/${kind}`",
      "  return 'https://c.example.org:9443/y'",
      '}',
      "fetch(endpoint('a'))",
      ''
    ].join('\n'))
    expect(found.rows).toEqual(['net.https.connect a.example.org:443 main.js:6', 'net.https.connect b.example.org:443 main.js:6', 'net.https.connect c.example.org:9443 main.js:6'])
    expect(found.warnings).toEqual([])
  })

  it('is read through a function that returns what another function of the file returns', async () => {
    const found = await read("const inner = () => 'https://deep.example.org/'\nconst outer = () => inner()\nfetch(outer())\n")
    expect(found.rows).toEqual(['net.https.connect deep.example.org:443 main.js:3'])
  })

  it('says nothing of a relative address, which is the site\'s own', async () => {
    const found = await read("function api (name) { return '/api/' + name }\nconst home = () => '/home'\nfetch(api('notes'))\nfetch(home())\n")
    expect(found).toEqual({ rows: [], warnings: [] })
  })

  it('warns at the line of the fetch when a return does not fold, whatever the other returns say', async () => {
    const found = await read("function target (kind) {\n  if (kind) return 'https://known.example.org/'\n  return localStorage.getItem('feed')\n}\nfetch(target(1))\n")
    expect(found.rows).toEqual(['net.https.connect known.example.org:443 main.js:5'])
    expect(found.warnings).toEqual(['host main.js:5'])
  })

  it('warns once for a function whose every return is unread, with the words of a host that is not written', async () => {
    const project = projectOf({
      'orivon.json': '{ "framework": "html" }\n',
      'package.json': '{ "name": "acme-notes", "version": "1.0.0" }\n',
      'index.html': '<!doctype html>\n<html><body><script type="module" src="./main.js"></script></body></html>\n',
      'main.js': 'const settings = JSON.parse(localStorage.getItem("settings"))\nconst feed = () => settings.feed\nawait fetch(feed())\nawait fetch(feed())\n'
    })
    const found = await detect(project)
    expect(found.warnings).toEqual([
      { kind: 'host', text: words.warnHost('net.https.connect', 'host:port'), file: 'main.js', line: 3 },
      { kind: 'host', text: words.warnHost('net.https.connect', 'host:port'), file: 'main.js', line: 4 }
    ])
    expect(found.rows).toEqual([])
  })

  it('leaves a function that is not the file\'s own unread and unwarned, as a fetch of a variable is', async () => {
    const found = await read("import { apiUrl } from './api.js'\nconst target = apiUrl('/x')\nfetch(apiUrl('/y'))\nfetch(target)\nfetch(String(1))\nfetch(globalThis.where())\n")
    expect(found).toEqual({ rows: [], warnings: [] })
  })

  it('is answered by the orivon.json that declares the host: the warning is left out', async () => {
    const project = projectOf({
      'orivon.json': '{ "framework": "html", "capabilities": { "net": { "https": { "connect": ["*:443"] } } } }\n',
      'package.json': '{ "name": "acme-notes", "version": "1.0.0" }\n',
      'index.html': '<!doctype html>\n<html><body><script type="module" src="./main.js"></script></body></html>\n',
      'main.js': 'const feed = () => globalThis.feedAddress\nfetch(feed())\n'
    })
    expect((await detect(project)).warnings).toEqual([])
  })

  it('leaves a function that is assigned again, or a generator, unread and unwarned: the reader is not sure of what it returns', async () => {
    const found = await read("let url = () => 'https://first.example.org/'\nurl = () => globalThis.other\nfetch(url())\nfunction* gen () { yield 'https://gen.example.org/' }\nfetch(gen())\n")
    expect(found.rows).toEqual([])
    expect(found.warnings).toEqual([])
  })
})
