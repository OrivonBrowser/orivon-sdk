import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeEvent, loadPage, pressable } from './gate-dom.ts'
import type { FakeElement, Page, PageOptions } from './gate-dom.ts'
import { sharedCore } from './gate-harness.ts'

// The invitation the page is: the site's own title, description, icon and background picture from the tag, laid out in the markup a look's
// stylesheet is written against. The class names below are that contract: a change to one is a change to every look.

const core = sharedCore()
const words = core.WORDS as Record<string, string>
const worksBest = core.WORDS.worksBest as (title: string) => string
const NAMED = 'https://vitalik.eth.limo/'
const BESIDE = 'https://example.com/orivon/gate/'
const INVITE = { title: 'Acme shop', description: 'Buy and sell with no middleman.', icon: 'site-icon.png', background: 'site-background.jpg' }

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function shown (options: PageOptions = {}): Page {
  const page = loadPage({ address: NAMED, ...options })
  page.parse()
  page.settle()
  return page
}

const classOf = (node: FakeElement): string => node.getAttribute('class') ?? ''
const shape = (node: FakeElement): string => `${node.tag}.${classOf(node)}`
const part = (page: Page, name: string): FakeElement => {
  const found = page.all().find((node) => classOf(node).split(' ').includes(name))
  if (found === undefined) throw new Error(`no .${name}`)
  return found
}
const shownText = (node: FakeElement): string => (node.getAttribute('hidden') === null ? node.textContent : '')

describe('what the tag says of the site', () => {
  it('reads a title, a description and the two pictures, each only when given', () => {
    expect(core.configOf({ ...INVITE })).toEqual({ mode: 'page', address: '', mount: '', ...INVITE })
    expect(core.configOf({})).toEqual({ mode: 'page', address: '', mount: '' })
    expect(core.configOf({ title: '', description: '  ', icon: '', background: '' })).toEqual({ mode: 'page', address: '', mount: '' })
  })

  it('reads the title and the description as one line', () => {
    expect(core.configOf({ title: '  Acme\n  shop ', description: 'One\tline\r\nonly' })).toMatchObject({ title: 'Acme shop', description: 'One line only' })
  })

  it('takes a picture by its file name beside the script alone, with an extension a picture has: no folder, no other host, no other file', () => {
    for (const name of ['site-icon.png', 'site-icon.SVG', 'a.jpeg', 'a.jpg', 'a.webp', 'a.avif', 'a.gif', 'my_icon-2.svg']) expect(core.configOf({ icon: name }).icon, name).toBe(name)
    for (const name of ['../icon.png', 'img/icon.png', 'https://tracker.example/icon.png', '//tracker.example/icon.png', 'javascript:alert(1).png', 'icon.png?x=1', 'icon.png#a', 'icon.ico', 'icon.html', '.icon.png', 'icon', ' icon.png', 5, null]) {
      expect(core.configOf({ icon: name, background: name }), String(name)).toEqual({ mode: 'page', address: '', mount: '' })
    }
  })

  it('words the card after the title, and the note under Continue', () => {
    expect(worksBest('Acme shop')).toBe('Acme shop works best in Orivon.')
    expect(words.invited).toBe("You've been invited to open")
    expect(words.kind).toBe('Web3site')
    expect(words.continue).toBe('Continue in this browser')
    expect(words.note).toBe('It may not work here.')
  })
})

describe('the page', () => {
  it('is built in the markup a look is written against', () => {
    const page = shown({ data: INVITE })
    const top = part(page, 'page')
    expect(top.tag).toBe('div')
    expect(top.children.map(shape)).toEqual(['div.backdrop', 'header.brand', 'main.card'])
    expect(part(page, 'brand').children.map(shape)).toEqual(['img.mark', 'span.word'])
    expect(part(page, 'card').children.map(shape)).toEqual(['div.banner', 'img.icon', 'p.eyebrow', 'h1.title', 'p.description', 'p.meta', 'div.status', 'div.actions', 'p.note', 'div.slot'])
    expect(part(page, 'meta').children.map(shape)).toEqual(['span.name', 'span.kind'])
    expect(part(page, 'status').children.map(shape)).toEqual(['p.line', 'p.hint'])
  })

  it('says what the attributes of the contract say: hidden layers, the heading that labels the card, a status element and an icon with no words of its own', () => {
    const page = shown({ data: INVITE })
    expect(part(page, 'backdrop').getAttribute('aria-hidden')).toBe('true')
    expect(part(page, 'banner').getAttribute('aria-hidden')).toBe('true')
    expect(part(page, 'banner').children).toEqual([])
    expect(part(page, 'card').getAttribute('aria-labelledby')).toBe('title')
    expect(part(page, 'title').getAttribute('id')).toBe('title')
    expect(part(page, 'title').getAttribute('tabindex')).toBe('-1')
    expect(part(page, 'status').getAttribute('role')).toBe('status')
    expect(part(page, 'icon').getAttribute('alt')).toBe('')
    expect(part(page, 'word').textContent).toBe('Orivon')
    expect(page.world.focused).toBe(part(page, 'title'))
  })

  it('invites the visitor to the site by its title, with its description, its name and what it is', () => {
    const page = shown({ data: INVITE })
    expect(part(page, 'eyebrow').textContent).toBe("You've been invited to open")
    expect(part(page, 'title').textContent).toBe('Acme shop')
    expect(part(page, 'description').textContent).toBe('Buy and sell with no middleman.')
    expect(part(page, 'name').textContent).toBe('vitalik.eth')
    expect(part(page, 'kind').textContent).toBe('Web3site')
    expect(page.status()).toEqual({ line: words.line, hint: '' })
  })

  it('takes the title of the document where the tag gives none, and says what it said before where there is neither', () => {
    expect(part(shown({ title: 'From the page' }), 'title').textContent).toBe('From the page')
    const bare = shown()
    expect(part(bare, 'title').textContent).toBe(words.title)
    expect(part(bare, 'eyebrow').textContent).toBe('')
    expect(part(bare, 'description').textContent).toBe('')
  })

  it('does not say the line twice: a description that is the line itself is left to the status', () => {
    const page = shown({ data: { description: words.line as string } })
    expect(part(page, 'description').textContent).toBe('')
    expect(page.status().line).toBe(words.line)
  })

  it('names nothing beside Web3site where there is no address to hand over', () => {
    const page = shown({ address: 'https://shop.example.com/' })
    expect(part(page, 'name').textContent).toBe('')
    expect(part(page, 'kind').textContent).toBe('Web3site')
  })

  it('loads the pictures the tag names from beside the script, and sets the background through the style object, never a style attribute', () => {
    const page = shown({ data: INVITE })
    expect(part(page, 'icon').getAttribute('src')).toBe(`${BESIDE}site-icon.png`)
    expect(part(page, 'page').style.values.get('--background')).toBe(`url("${BESIDE}site-background.jpg")`)
    expect(page.all().filter((node) => node.getAttribute('style') !== null)).toEqual([])
  })

  it('shows the default icon and background, served beside the script, where the tag names none or names one it does not take', () => {
    for (const data of [{}, { icon: '../x.png', background: 'https://tracker.example/x.png' }]) {
      const page = shown({ data })
      expect(part(page, 'icon').getAttribute('src')).toBe(`${BESIDE}default-icon.svg`)
      expect(part(page, 'page').style.values.get('--background')).toBe(`url("${BESIDE}default-background.svg")`)
    }
  })

  it('leaves the page working when the icon does not load: the icon is hidden, nothing else changes', () => {
    const page = shown({ data: INVITE })
    part(page, 'icon').dispatchEvent(new FakeEvent('error'))
    expect(part(page, 'icon').getAttribute('hidden')).toBe('')
    expect(page.controls().map((control) => control.id)).toEqual(['open', 'continue'])
    expect(page.world.errors).toEqual([])
  })

  it('gives the first control the class primary and the others secondary, and says under Continue in this browser that it may not work here', () => {
    const page = shown({ data: INVITE })
    expect(page.controls().map((control) => `${control.id ?? '?'}:${control.className ?? ''}:${control.text}`)).toEqual(['open:primary:Open in Orivon', 'continue:secondary:Continue in this browser'])
    expect(part(page, 'note').textContent).toBe('It may not work here.')
    pressable(page, 'open').click()
    page.flush()
    expect(page.controls().map((control) => `${control.id ?? '?'}:${control.className ?? ''}`)).toEqual(['open:primary', 'continue:secondary'])
    expect(part(page, 'note').textContent).toBe('')
  })

  it('in Orivon, while the site waits for its permissions, keeps its own heading and line, with the icon and the title above them', () => {
    const page = shown({ inOrivon: true, data: { ...INVITE, wait: 'grant' } })
    expect(part(page, 'icon').getAttribute('src')).toBe(`${BESIDE}site-icon.png`)
    expect(part(page, 'eyebrow').textContent).toBe('Acme shop')
    expect(part(page, 'title').textContent).toBe(words.waiting)
    expect(page.status().line).toBe(words.needs)
    expect(shownText(part(page, 'description'))).toBe('')
    expect(shownText(part(page, 'meta'))).toBe('')
    expect(part(page, 'note').textContent).toBe('')
    expect(page.controls()).toEqual([])
  })
})

describe('the card', () => {
  it('shows the icon beside the line, which names the site by its title', () => {
    const page = shown({ data: { ...INVITE, mode: 'card' } })
    expect(page.box()?.tag).toBe('aside')
    const icon = part(page, 'icon')
    expect(icon.getAttribute('src')).toBe(`${BESIDE}site-icon.png`)
    expect(icon.parent?.children.map(shape)).toEqual(['img.icon', 'div.status'])
    expect(page.status().line).toBe('Acme shop works best in Orivon.')
  })

  it('says what it said before where there is no title, and draws no page parts', () => {
    const page = shown({ data: { mode: 'card' } })
    expect(page.status().line).toBe(words.card)
    expect(page.all().some((node) => ['eyebrow', 'note', 'backdrop'].includes(classOf(node)))).toBe(false)
  })
})
