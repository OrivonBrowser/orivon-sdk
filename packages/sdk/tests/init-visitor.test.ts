// What `init` writes for the visitor page of a project: the title, description, icon and background picture in `gate` of orivon.json, the
// pictures in `.orivon/visitor-page/`, and a .gitignore that keeps them. Each source of the title and of the icon, the defaults, and what is never
// written over.
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { visitorBytes } from '../src/bundle/visitor.ts'
import { visitorDefaultLine } from '../src/bundle/visitor-core.ts'
import { keepingInvite } from '../src/commands/init-ignore.ts'
import { inviteProject } from '../src/commands/init-visitor.ts'
import { findInvite } from '../src/commands/init-visitor-find.ts'
import type { Io } from '../src/main.ts'
import { loadProject } from '../src/project.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'

const LINE = 'To open it you need a browser that supports its advanced capabilities.'

/** A PNG header of `width` pixels: what init reads of a PNG, and nothing more. */
const png = (width: number): Buffer => {
  const head = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 0, 0, 0, 0, 0])
  head.writeUInt32BE(width, 16)
  head.writeUInt32BE(width, 20)
  return head
}
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>\n'

/** A project folder holding `files`, each path from the folder. */
function project (files: Record<string, string | Buffer>): string {
  const root = temporary()
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), body)
  }
  return root
}
const page = (head: string): string => `<!doctype html>\n<html><head>${head}</head><body></body></html>\n`
const found = (files: Record<string, string | Buffer>, raw: Record<string, unknown> = {}): ReturnType<typeof findInvite> => {
  const root = project(files)
  const pkg = typeof files['package.json'] === 'string' ? JSON.parse(files['package.json']) as Record<string, unknown> : {}
  return findInvite(root, raw, pkg, LINE)
}
const lines = (): { io: Io, out: string[] } => {
  const out: string[] = []
  return { io: { cwd: '/', env: {}, out: (line) => out.push(line), err: () => undefined }, out }
}
const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf8')

describe('the title and the description init takes', () => {
  it('reads the visitor page\'s own line from core.js, the last description', () => {
    expect(visitorDefaultLine()).toBe(LINE)
  })

  it('take the entry page\'s title and description, as one line, its text decoded', () => {
    expect(found({ 'index.html': page('<title>  Tom &amp; Jerry\n shop </title><meta name="description" content="Cheese, &quot;fresh&quot;.">') })).toEqual({ title: 'Tom & Jerry shop', description: 'Cheese, "fresh".' })
  })

  it('pass over a title or a description a framework writes into every new project', () => {
    for (const title of ['Vite + React + TS', 'Vite App', 'Create Next App', 'React App', 'Svelte app', 'Web3site', 'vite + vue']) {
      expect(found({ 'index.html': page(`<title>${title}</title>`), 'package.json': JSON.stringify({ name: 'acme-shop' }) }).title, title).toBe('acme-shop')
    }
    expect(found({ 'public/index.html': page('<title>React App</title><meta name="description" content="Web site created using create-react-app">') }).description).toBe(LINE)
  })

  it('fall back to productName, the name without its scope, then the folder\'s name', () => {
    expect(found({ 'package.json': JSON.stringify({ productName: 'Acme Shop', name: '@acme/shop' }) }).title).toBe('Acme Shop')
    expect(found({ 'package.json': JSON.stringify({ name: '@acme/shop' }) }).title).toBe('shop')
    const root = project({})
    expect(findInvite(root, {}, {}, LINE).title).toBe(basename(root))
  })

  it('take package.json\'s description, then the visitor page\'s line', () => {
    expect(found({ 'package.json': JSON.stringify({ description: 'A shop.' }) }).description).toBe('A shop.')
    expect(found({}).description).toBe(LINE)
  })

  it('cut a title to 80 characters and a description to 300', () => {
    const got = found({ 'index.html': page(`<title>${'t'.repeat(100)}</title><meta name="description" content="${'d'.repeat(400)}">`) })
    expect([got.title.length, got.description?.length]).toEqual([80, 300])
  })

  it('read a Next.js layout\'s metadata, but the words create-next-app writes', () => {
    expect(found({ 'app/layout.tsx': "export const metadata: Metadata = { title: 'Acme', description: \"Shop.\" }\n" })).toMatchObject({ title: 'Acme', description: 'Shop.' })
    expect(found({ 'src/app/layout.js': "export const metadata = {\n  title: { default: 'Acme' },\n}\n" }).title).toBe('Acme')
    expect(found({ 'app/layout.tsx': 'export const metadata = { title: "Create Next App", description: "Generated by create next app" }\n', 'package.json': JSON.stringify({ name: 'x' }) })).toEqual({ title: 'x', description: LINE })
  })

  it('take the page an Electron block names, and the page of a folder of pages', () => {
    expect(found({ 'src/renderer/index.html': page('<title>Notes</title>') }, { electron: { main: 'main.js', page: ['src/renderer/index.html'] } }).title).toBe('Notes')
    expect(found({ 'site/index.html': page('<title>Folder</title>') }, { site: 'site' }).title).toBe('Folder')
  })
})

describe('the icon init takes from the project', () => {
  it('is the icon the entry page links, found where Vite serves the root from', () => {
    expect(found({ 'index.html': page('<link rel="icon" type="image/svg+xml" href="/vite.svg">'), 'public/vite.svg': SVG }).icon).toBe('public/vite.svg')
  })

  it('is SvelteKit\'s, behind its token, in static/', () => {
    expect(found({ 'src/app.html': page('<link rel="icon" href="%sveltekit.assets%/favicon.png">'), 'static/favicon.png': png(128) }).icon).toBe('static/favicon.png')
  })

  it('is a page\'s apple-touch-icon, and a page\'s own file beside it', () => {
    expect(found({ 'index.html': page('<link rel="apple-touch-icon" href="touch.png">'), 'touch.png': png(180) }).icon).toBe('touch.png')
  })

  it('is Next.js\'s app/icon or app/apple-icon', () => {
    expect(found({ 'app/icon.png': png(512) }).icon).toBe('app/icon.png')
    expect(found({ 'src/app/apple-icon.png': png(180) }).icon).toBe('src/app/apple-icon.png')
  })

  it('is the largest icon of a web manifest, with its address taken from where the manifest is', () => {
    const manifest = JSON.stringify({ icons: [{ src: 'logo192.png', sizes: '192x192' }, { src: '/logo512.png', sizes: '512x512' }, { src: 'favicon.ico', sizes: '64x64 32x32' }] })
    expect(found({ 'public/manifest.json': manifest, 'public/logo192.png': png(192), 'public/logo512.png': png(512) }).icon).toBe('public/logo512.png')
    expect(found({ 'index.html': page('<link rel="manifest" href="/app.webmanifest">'), 'public/app.webmanifest': JSON.stringify({ icons: [{ src: 'a.webp', sizes: '96x96' }] }), 'public/a.webp': 'webp' }).icon).toBe('public/a.webp')
  })

  it('is icon.*, logo*.*, favicon.svg or favicon.png of public/ or static/', () => {
    expect(found({ 'public/icon.png': png(256) }).icon).toBe('public/icon.png')
    expect(found({ 'static/logo-mark.svg': SVG }).icon).toBe('static/logo-mark.svg')
    expect(found({ 'public/favicon.png': png(32) }).icon).toBe('public/favicon.png')
  })

  it('is an Electron app\'s builder icon: build/icon.png, the icon of its builder configuration, assets/icon.png', () => {
    expect(found({ 'build/icon.png': png(512) }).icon).toBe('build/icon.png')
    expect(found({ 'package.json': JSON.stringify({ build: { icon: 'resources/app' } }), 'resources/app.png': png(256) }).icon).toBe('resources/app.png')
    expect(found({ 'electron-builder.json': JSON.stringify({ icon: 'art/icon.png' }), 'art/icon.png': png(256) }).icon).toBe('art/icon.png')
    expect(found({ 'assets/icon.png': png(1024) }).icon).toBe('assets/icon.png')
  })

  it('prefers an SVG wherever it was found, then a PNG of 128 px or more, then any other picture, each the first found', () => {
    expect(found({ 'index.html': page('<link rel="icon" href="/small.png"><link rel="icon" href="/big.png">'), 'public/small.png': png(32), 'public/big.png': png(128), 'public/logo.svg': SVG }).icon).toBe('public/logo.svg')
    expect(found({ 'index.html': page('<link rel="icon" href="/small.png">'), 'public/small.png': png(32), 'build/icon.png': png(512) }).icon).toBe('build/icon.png')
    expect(found({ 'index.html': page('<link rel="icon" href="/small.png">'), 'public/small.png': png(32), 'public/logo.jpg': 'jpg' }).icon).toBe('public/small.png')
  })

  it('never takes an .ico, an address of another host, or a file outside the project', () => {
    expect(found({ 'index.html': page('<link rel="icon" href="/favicon.ico">'), 'public/favicon.ico': 'ico' }).icon).toBeUndefined()
    expect(found({ 'index.html': page('<link rel="icon" href="https://cdn.example/icon.svg"><link rel="icon" href="//cdn.example/i.svg"><link rel="icon" href="../../etc/icon.svg">') }).icon).toBeUndefined()
    const outside = project({ 'icon.svg': SVG })
    const root = project({ 'index.html': page('<link rel="icon" href="/linked.svg">') })
    mkdirSync(join(root, 'public'))
    symlinkSync(join(outside, 'icon.svg'), join(root, 'public/linked.svg'))
    expect(findInvite(root, {}, {}, LINE).icon).toBeUndefined()
  })
})

describe('what init writes', () => {
  it('adds the four to gate, with the project\'s icon copied and the visitor page\'s background, and loads as a project with no finding', () => {
    const root = project({ 'orivon.json': '{\n  "framework": "react"\n}\n', 'index.html': page('<title>Acme</title><link rel="icon" href="/logo.png">'), 'public/logo.png': png(256) })
    const { io, out } = lines()
    expect(inviteProject(root, io)).toEqual({ title: 'Acme', description: LINE, icon: '.orivon/visitor-page/icon.png', background: '.orivon/visitor-page/background.svg' })
    expect(JSON.parse(read(root, 'orivon.json'))).toEqual({ framework: 'react', gate: { title: 'Acme', description: LINE, icon: '.orivon/visitor-page/icon.png', background: '.orivon/visitor-page/background.svg' } })
    expect(readFileSync(join(root, '.orivon/visitor-page/icon.png')).equals(png(256))).toBe(true)
    expect(readFileSync(join(root, '.orivon/visitor-page/background.svg')).equals(visitorBytes('default-background.svg'))).toBe(true)
    expect(out).toEqual([words.initVisitorInvite(['title', 'description', 'icon', 'background'], '.orivon/visitor-page', false)])
    expect(loadProject(root).findings).toEqual([])
  })

  it('copies the visitor page\'s own icon for a project that has none', () => {
    const root = project({ 'orivon.json': '{}\n' })
    inviteProject(root, lines().io)
    expect(readFileSync(join(root, '.orivon/visitor-page/icon.svg')).equals(visitorBytes('default-icon.svg'))).toBe(true)
  })

  it('makes a bare mode word an object that keeps the mode, keeps the other keys of the file in their order and its indent', () => {
    const root = project({ 'orivon.json': '{\n\t"gate": "card",\n\t"framework": "vue"\n}\n' })
    inviteProject(root, lines().io)
    const text = read(root, 'orivon.json')
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['gate', 'framework'])
    expect(text).toMatch(/^\{\n\t"gate": \{\n\t\t"mode": "card",\n\t\t"title": /)
  })

  it('writes over no key and no file: a key there is kept and its picture not written, a picture there is named and kept', () => {
    const root = project({ 'orivon.json': JSON.stringify({ gate: { mode: 'page', title: 'Mine', icon: 'art/me.svg' } }), 'art/me.svg': SVG, '.orivon/visitor-page/background.jpg': 'mine' })
    const { io, out } = lines()
    inviteProject(root, io)
    expect(JSON.parse(read(root, 'orivon.json'))).toEqual({ gate: { mode: 'page', title: 'Mine', icon: 'art/me.svg', description: LINE, background: '.orivon/visitor-page/background.jpg' } })
    expect(read(root, '.orivon/visitor-page/background.jpg')).toBe('mine')
    expect(out).toEqual([words.initVisitorInvite(['description', 'background'], undefined, false)])
  })

  it('does nothing, and says nothing, for a project whose gate is off, or that has the four already', () => {
    for (const gate of ['off', { mode: 'off' }]) {
      const root = project({ 'orivon.json': JSON.stringify({ gate }), '.gitignore': '.orivon/\n' })
      const { io, out } = lines()
      expect(inviteProject(root, io)).toBeUndefined()
      expect([out, read(root, 'orivon.json'), read(root, '.gitignore')]).toEqual([[], JSON.stringify({ gate }), '.orivon/\n'])
    }
    const root = project({ 'orivon.json': '{}' })
    inviteProject(root, lines().io)
    const second = lines()
    const before = read(root, 'orivon.json')
    inviteProject(root, second.io)
    expect([second.out, read(root, 'orivon.json')]).toEqual([[], before])
  })

  it('names what it would write with dry, and writes nothing', () => {
    const root = project({ 'orivon.json': '{}', '.gitignore': '.orivon/\n' })
    const { io, out } = lines()
    inviteProject(root, io, true)
    expect(out).toEqual([words.initVisitorInvite(['title', 'description', 'icon', 'background'], '.orivon/visitor-page', true), words.initVisitorIgnore(true)])
    expect([read(root, 'orivon.json'), read(root, '.gitignore')]).toEqual(['{}', '.orivon/\n'])
  })

  it('makes the line of .gitignore that ignores .orivon/ whole the two that keep the visitor page\'s pictures, and says so', () => {
    const root = project({ 'orivon.json': '{}', '.gitignore': 'node_modules/\n.orivon/\ndist/\n' })
    const { io, out } = lines()
    inviteProject(root, io)
    expect(read(root, '.gitignore')).toBe('node_modules/\n.orivon/*\n!.orivon/visitor-page/\ndist/\n')
    expect(out.at(-1)).toBe(words.initVisitorIgnore(false))
  })
})

describe('the .gitignore line of the working folder', () => {
  it('becomes the two lines in each way it names the folder whole, from the root where it was, keeping the line ends', () => {
    expect(keepingInvite('.orivon\n')).toBe('.orivon/*\n!.orivon/visitor-page/\n')
    expect(keepingInvite('/.orivon/\r\nx\r\n')).toBe('/.orivon/*\r\n!/.orivon/visitor-page/\r\nx\r\n')
    expect(keepingInvite('a\n.orivon/')).toBe('a\n.orivon/*\n!.orivon/visitor-page/')
  })

  it('gets the exception after a * line that has none, and is left as it is when it keeps the pictures or names no such folder', () => {
    expect(keepingInvite('.orivon/*\n')).toBe('.orivon/*\n!.orivon/visitor-page/\n')
    expect(keepingInvite('.orivon/*\n!.orivon/visitor-page/\n')).toBeUndefined()
    expect(keepingInvite('node_modules/\n.orivonx/\n')).toBeUndefined()
  })
})
