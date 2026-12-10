// What `check` takes for the SDK's own addresses in a page, and what it says of an entry page that has no file of its own to follow. A page's
// reading leaves out what `build` wrote (the visitor page's two scripts, the link to the manifest, the files its moved scripts go into) only
// when an address is exactly the one `build` writes at that place: nothing with a scheme or a host, and no other folder, is taken for one.
import { describe, expect, it } from 'vitest'
import { reachRules } from '../src/rules/reach.ts'
import { pageReferences } from '../src/rules/reach-refs.ts'
import type { ProjectSettings } from '../src/project.ts'
import { hint } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { CONFIG, REAL, TABLE, memorySite } from './support.ts'

const addresses = (text: string, path: string): string[] => pageReferences(text, { path }).references.map((one) => one.address)
const HASH = '0123456789ab'

describe('what a page\'s reading leaves out as the SDK\'s own', () => {
  it.each([
    ['from the root', 'index.html', '/'],
    ['relative, at the root of the site', 'index.html', ''],
    ['relative, one folder down', 'docs/index.html', '../'],
    ['relative, three folders down', 'a/b/c/index.html', '../../../'],
    ['from the root, in a folder', 'docs/guide/index.html', '/']
  ])('the two scripts, the link and the moved files in the form and place build writes them, %s', (_name, path, up) => {
    const folder = path.slice(0, path.lastIndexOf('/') + 1)
    const stem = path.slice(path.lastIndexOf('/') + 1).replace(/\.html$/, '')
    const moved = up === '/' ? `/${folder}${stem}.inline.${HASH}.js` : `./${stem}.early.${HASH}.js`
    const text = `<head><script src="${up}orivon-gate/core.js"></script><script src="${up}orivon-gate/gate.js"></script><link rel="orivon-manifest" href="${up}.well-known/orivon.json"><script src="${moved}"></script><script src="${up}app.js"></script></head>`
    expect(addresses(text, path)).toEqual([`${up}app.js`])
    expect(pageReferences(text, { path, own: true }).references).toHaveLength(5)
  })

  it.each([
    ['a script of another host named like a moved file', '<script src="https://cdn.example/app.inline.0123456789ab.js"></script>', 'https://cdn.example/app.inline.0123456789ab.js'],
    ['a script of any host named like a moved file, written without a scheme', '<script src="//cdn.example/index.inline.0123456789ab.js"></script>', '//cdn.example/index.inline.0123456789ab.js'],
    ['a module preload of another host named like an early file', '<link rel="modulepreload" href="https://cdn.example/x.early.0123456789ab.js">', 'https://cdn.example/x.early.0123456789ab.js'],
    ['a script named like a moved file of a kind build writes none of', '<script src="./index.handlers.0123456789ab.js"></script>', './index.handlers.0123456789ab.js'],
    ['a script of another host named like the visitor page\'s', '<script src="https://cdn.example/orivon-gate/gate.js"></script>', 'https://cdn.example/orivon-gate/gate.js'],
    ['the page\'s own relative orivon-gate/gate.js, when build writes ../ before it', '<script src="orivon-gate/gate.js"></script>', 'orivon-gate/gate.js'],
    ['a ./ before the visitor page\'s script, which build does not write', '<script src="./orivon-gate/core.js"></script>', './orivon-gate/core.js'],
    ['too many ../ before it', '<script src="../../orivon-gate/core.js"></script>', '../../orivon-gate/core.js'],
    ['an early file of another host', '<script src="https://cdn.example/app.early.0123456789ab.js"></script>', 'https://cdn.example/app.early.0123456789ab.js'],
    ['an early file of another page\'s name', '<script src="./app.early.0123456789ab.js"></script>', './app.early.0123456789ab.js'],
    ['a moved file of another page\'s name', '<script src="./app.inline.0123456789ab.js"></script>', './app.inline.0123456789ab.js'],
    ['a moved file with no ./ before it', '<script src="index.inline.0123456789ab.js"></script>', 'index.inline.0123456789ab.js'],
    ['a moved file from the root of another folder', '<script src="/other/index.inline.0123456789ab.js"></script>', '/other/index.inline.0123456789ab.js'],
    ['a script named like the visitor page\'s with a query', '<script src="/orivon-gate/gate.js?v=1"></script>', '/orivon-gate/gate.js?v=1'],
    ['a preload of the visitor page\'s script, which build never writes', '<link rel="modulepreload" href="/orivon-gate/core.js">', '/orivon-gate/core.js'],
    ['an anchor to the manifest', '<a href="/.well-known/orivon.json">m</a>', '/.well-known/orivon.json']
  ])('counts %s as the page\'s own', (_name, head, address) => {
    expect(addresses(`<head>${head}</head>`, 'docs/index.html').concat(addresses(`<head>${head}</head>`, 'index.html'))).toContain(address)
  })

  it.each([
    ['from the root', 'index.html', '/'],
    ['relative, one folder down', 'docs/index.html', '../'],
    ['from the root, in a folder', 'docs/guide/index.html', '/']
  ])('leaves the early file out, in the form and place build writes it, %s', (_name, path, up) => {
    const folder = path.slice(0, path.lastIndexOf('/') + 1)
    const early = up === '/' ? `/${folder}index.early.${HASH}.js` : `./index.early.${HASH}.js`
    const text = `<head><script src="${early}"></script><script src="${up}app.js"></script></head>`
    expect(addresses(text, path)).toEqual([`${up}app.js`])
    expect(pageReferences(text, { path, own: true }).builtRelative).toBe(up !== '/')
  })

  it('reads a <base> as build does: what stands after it resolves against the folder it names, what stands before it against the page', () => {
    const text = '<head><script src="../../orivon-gate/core.js"></script><base href="/docs/"><script src="../orivon-gate/gate.js"></script><link rel="orivon-manifest" href="../.well-known/orivon.json"><script src="../../orivon-gate/other.js"></script></head>'
    expect(addresses(text, 'docs/a/page.html')).toEqual(['../../orivon-gate/other.js'])
    const wrong = '<head><script src="../orivon-gate/core.js"></script><base href="/docs/"><script src="../../orivon-gate/gate.js"></script></head>'
    expect(addresses(wrong, 'docs/a/page.html')).toEqual(['../orivon-gate/core.js', '../../orivon-gate/gate.js'])
  })

  it('says whether any address build wrote is relative, which only a page that stands where it was built can say', () => {
    const rooted = '<head><script src="/orivon-gate/core.js"></script><link rel="orivon-manifest" href="/.well-known/orivon.json"></head>'
    const relative = '<head><script src="orivon-gate/core.js"></script></head>'
    const moved = '<head><script src="./index.inline.0123456789ab.js"></script></head>'
    const link = '<head><link rel="orivon-manifest" href=".well-known/orivon.json"></head>'
    expect(pageReferences(rooted, { path: 'index.html' }).builtRelative).toBe(false)
    expect([relative, moved, link, '<head></head>'].map((text) => pageReferences(text, { path: 'index.html' }).builtRelative)).toEqual([true, true, true, false])
  })
})

describe('an entry page with no file of its own for what build wrote to follow', () => {
  const BUILD: ProjectSettings = { ...CONFIG, build: { command: 'vite build', output: 'dist' } }
  const page = (head: string, path = 'index.html'): Record<string, string> => ({ [path]: `<!doctype html>\n<html>\n<head>\n${head}\n</head>\n<body></body>\n</html>\n` })
  const check = (files: Record<string, string>, config: ProjectSettings = BUILD): Finding[] => reachRules({ manifest: { orivonApiVersion: 0, id: 'com.example.site', name: 'Site', version: '1.0.0', entry: 'index.html' }, site: memorySite(files), config, target: REAL, entries: TABLE, definedHere: new Set<string>() })
  const tagsAt = (up: string): string => `<script src="${up}orivon-gate/core.js"></script><script src="${up}orivon-gate/gate.js"></script>`
  const linkAt = (up: string): string => `<link rel="orivon-manifest" href="${up}.well-known/orivon.json">`
  const TAGS = tagsAt('')
  const LINK = linkAt('')
  const MOVED = `<script src="./index.inline.${HASH}.js"></script>`
  const HINT = [hint('index.html', words.reachEntryNothingTells)]
  const GATE = { 'orivon-gate/core.js': '', 'orivon-gate/gate.js': '', [`index.inline.${HASH}.js`]: '' }

  it('is one hint on the entry page when the files build wrote are relative and the page names no script or style sheet of its own', () => {
    expect(check({ ...page(`${TAGS}${LINK}${MOVED}`), ...GATE })).toEqual(HINT)
    expect(check({ ...page(`${TAGS}${LINK}`), ...GATE })).toEqual(HINT)
    expect(check({ ...page(LINK) })).toEqual(HINT)
    expect(check({ ...page(`${TAGS}${LINK}<script src="https://cdn.example/a.js"></script>`), ...GATE }).filter((found) => found.what === words.reachEntryNothingTells)).toHaveLength(1)
  })

  it.each(['./app.js', '/app.js'])('says the page loads none through a tag or an @import when an inline module imports "%s", and lets no import decide the form', (specifier) => {
    const found = check({ ...page(`${TAGS}${LINK}<script type="module">import "${specifier}"</script>`), ...GATE, 'app.js': '' }).filter((one) => one.what === words.reachEntryNothingTells)
    expect(found).toEqual(HINT)
    expect(found[0]?.what).toContain('loads no script or style sheet of its own through a tag or an @import, so')
    expect(found[0]?.what, 'an import of an inline module is a file the page loads').not.toContain('loads no script or style sheet of its own, so')
  })

  it('is said for the entry page only, once for the site, in a project with a build', () => {
    const files = { ...page(`${TAGS}${LINK}`), ...page(`${tagsAt('../')}${linkAt('../')}`, 'docs/guide.html'), ...GATE }
    expect(check(files).filter((found) => found.what === words.reachEntryNothingTells).map((found) => found.file)).toEqual(['index.html'])
    expect(check({ ...page(`${TAGS}${LINK}`), ...GATE }, CONFIG)).toEqual([])
  })

  it('is quiet when the files build wrote are from the root, or the page has a file of its own, or its <base> leaves the page before them', () => {
    const root = '<script src="/orivon-gate/core.js"></script><link rel="orivon-manifest" href="/.well-known/orivon.json">'
    expect(check({ ...page(`${root}<base href="/">`), ...GATE }).filter((found) => found.what === words.reachEntryNothingTells)).toEqual([])
    expect(check({ ...page(`${root}<script src="/app.js"></script>`), ...GATE, 'app.js': '' }).filter((found) => found.what === words.reachEntryNothingTells)).toEqual([])
    expect(check({ ...page(`<base href="/">${TAGS}${LINK}`), ...GATE }).filter((found) => found.what === words.reachEntryNothingTells)).toEqual([])
    expect(check({ ...page(`${TAGS}${LINK}<base href="https://cdn.example/">`), ...GATE }).filter((found) => found.what === words.reachEntryNothingTells)).toEqual(HINT)
  })

  it('is said when a root <base> stands after the addresses build wrote, which it does not reach', () => {
    expect(check({ ...page(`${TAGS}<base href="/">${LINK}`), ...GATE }).filter((found) => found.what === words.reachEntryNothingTells)).toEqual(HINT)
    expect(check({ ...page(`${TAGS}${LINK}<base href="/">`), ...GATE }).filter((found) => found.what === words.reachEntryNothingTells)).toEqual(HINT)
  })

  it('leaves the hint for relative own files as it was, and does not add this one to it', () => {
    const found = check({ ...page(`${TAGS}${LINK}<script src="./app.js"></script>`), ...GATE, 'app.js': '' })
    expect(found.filter((one) => one.what === words.reachEntryRelative('./app.js', 4))).toHaveLength(1)
    expect(found.filter((one) => one.what === words.reachEntryNothingTells)).toEqual([])
  })

  it('says what happens at an address of more than one part and names <base href="/"> as the first thing in <head>', () => {
    expect(words.reachEntryNothingTells).toContain('/inbox/42')
    expect(words.reachEntryNothingTells).toContain('<base href="/"> as the first thing in <head>')
    expect(words.reachEntryNothingTells).toMatch(/^[ -~]*$/)
  })
})
