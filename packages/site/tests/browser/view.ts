import type { Page } from './driver.ts'

// What a test reads of the gate in a real page: one snapshot of everything the gate shows and where the focus is, and the waits that
// bring a test to a state.

/** The folder of the newest installers, as a test answers it itself, with what a browser downloads and does not show. */
export const INSTALLERS = 'https://latest.orivonstack.eth.limo/**'
export const AN_INSTALLER = { body: 'an installer', headers: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment' } }
/** Download Orivon on a computer: the newest installer of the system the engine runs on, by its name that holds no version. */
export const INSTALLER = /^https:\/\/latest\.orivonstack\.eth\.limo\/(?:Orivon-Setup-latest-x64\.exe|Orivon-latest-(?:arm64|x64)\.dmg|orivon_latest_amd64\.deb)$/
/** A computer of a system the gate has no installer for: its agent and its platform name none it knows. */
export const SYSTEMLESS = 'for (const [name, value] of [["platform", ""], ["userAgentData", undefined], ["userAgent", "Mozilla/5.0 (Haiku; x86_64) Gecko/20100101 Firefox/150.0"]]) Object.defineProperty(Navigator.prototype, name, { configurable: true, get: () => value })'

export interface ControlView { id: string | null, tag: string, text: string, href: string | null, rel: string | null, referrerpolicy: string | null, disabled: boolean, className: string, hidden: boolean }

export interface Snapshot {
  /** The gate's host element is in the document. */
  present: boolean
  mode: string | null
  /** `data-state` of the page or the card: the machine's state. */
  state: string | null
  fold: string | null
  line: string
  hint: string
  controls: ControlView[]
  /** The fold, close and chip buttons by their classes, and whether each is hidden. */
  tools: Array<{ name: string, label: string | null, hidden: boolean, expanded: string | null }>
  field: { value: string, readonly: boolean, selectedAll: boolean, focused: boolean } | null
  /** What holds the focus inside the gate: the heading, a control's `data-id`, a tool's class, the field; null where nothing in the gate does. */
  focus: string | null
  /** The document's own focused element, by tag. */
  documentFocus: string
}

/** Reads the gate. A function that is serialised into the page: it names nothing from outside. */
export async function snapshot (page: Page): Promise<Snapshot> {
  return page.evaluate(() => {
    const host = document.querySelector('orivon-gate')
    const root = host === null ? null : host.shadowRoot
    const out = { present: host !== null, mode: null, state: null, fold: null, line: '', hint: '', controls: [], tools: [], field: null, focus: null, documentFocus: document.activeElement === null ? '' : document.activeElement.tagName.toLowerCase() } as Record<string, unknown>
    if (host === null || root === null) return out
    out['mode'] = host.getAttribute('data-mode')
    const box = root.querySelector('main, aside')
    if (box !== null) {
      out['state'] = box.getAttribute('data-state')
      out['fold'] = box.getAttribute('data-fold')
    }
    out['line'] = root.querySelector('.line')?.textContent ?? ''
    out['hint'] = root.querySelector('.hint')?.textContent ?? ''
    out['controls'] = [...root.querySelectorAll('.actions > *')].map((node) => ({
      id: node.getAttribute('data-id'),
      tag: node.tagName.toLowerCase(),
      text: node.textContent ?? '',
      href: node.getAttribute('href'),
      rel: node.getAttribute('rel'),
      referrerpolicy: node.getAttribute('referrerpolicy'),
      disabled: node.getAttribute('aria-disabled') === 'true',
      className: node.getAttribute('class') ?? '',
      hidden: node.getClientRects().length === 0
    }))
    out['tools'] = [...root.querySelectorAll('.tool, .chip')].map((node) => ({
      name: (node.getAttribute('class') ?? '').split(' ').filter((name) => name !== 'tool')[0] ?? '',
      label: node.getAttribute('aria-label'),
      hidden: node.getClientRects().length === 0,
      expanded: node.getAttribute('aria-expanded')
    }))
    const field = root.querySelector('input.field') as HTMLInputElement | null
    if (field !== null) out['field'] = { value: field.value, readonly: field.readOnly, selectedAll: field.selectionStart === 0 && field.selectionEnd === field.value.length && field.value.length > 0, focused: root.activeElement === field }
    const at = root.activeElement
    if (at !== null) {
      const cls = at.getAttribute('class') ?? ''
      out['focus'] = at.tagName === 'H1' ? 'heading' : at.getAttribute('data-id') ?? (cls === '' ? at.tagName.toLowerCase() : cls.split(' ').slice(-1)[0])
    }
    return out
  }) as Promise<Snapshot>
}

/**
 * Waits for the page (`main`) or the card (`aside`) to be drawn and at rest, then reads it. The box slides in over a few frames, and a
 * place read while it moves is not the place it keeps, so every animation of the gate that ends is waited for.
 */
export async function drawn (page: Page, kind: 'page' | 'card' = 'page', timeout = 30000): Promise<Snapshot> {
  await page.locator(kind === 'page' ? 'orivon-gate main h1' : 'orivon-gate aside').first().waitFor({ state: 'visible', timeout })
  await page.evaluate(async () => {
    const root = document.querySelector('orivon-gate')?.shadowRoot
    if (root === null || root === undefined) return
    const ending = root.getAnimations().filter((animation) => Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)))
    await Promise.all(ending.map(async (animation) => { await animation.finished.catch(() => undefined) }))
  })
  return snapshot(page)
}

/** What the site's own scripts left: the markers `site.js` and the variants push. */
export async function ran (page: Page): Promise<string[] | undefined> {
  return page.evaluate(() => (window as unknown as { __siteRan?: string[] }).__siteRan)
}

/** The geometry of the gate's host element and of its page or card, as the visitor's screen holds it. */
export async function boxes (page: Page): Promise<{ host: { x: number, y: number, width: number, height: number, right: number, bottom: number }, box: { x: number, y: number, width: number, height: number, right: number, bottom: number } | null, viewport: { width: number, height: number }, scroll: { host: number, hostClient: number, document: number, documentClient: number } }> {
  return page.evaluate(() => {
    const host = document.querySelector('orivon-gate') as HTMLElement
    const box = host.shadowRoot?.querySelector('main, aside') ?? null
    const rect = (node: Element): Record<string, number> => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom } }
    return {
      host: rect(host),
      box: box === null ? null : rect(box),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      scroll: { host: host.scrollWidth, hostClient: host.clientWidth, document: document.documentElement.scrollWidth, documentClient: document.documentElement.clientWidth }
    }
  }) as never
}

export interface Placed {
  /** The word Orivon and the card below it, which holds the site's name, the status, the controls and the address field, in pixels from the window's top left. */
  top: number, bottom: number, left: number, right: number, height: number, width: number
  /** The middle of the two, from the window's top. */
  middle: number
  /** The window the page is drawn in, without a scrollbar of its own. */
  window: { width: number, height: number }
  /** The page's own scroll: where it is, how much it holds, and whether it scrolls sideways. */
  scroll: { top: number, height: number, sideways: boolean }
  /** Where the first thing the page draws starts, the word Orivon above the card, from the window's top. */
  start: number
  /** The top padding of the page, which is where what it draws starts when it does not fit. */
  padding: number
}

/**
 * Where the page's content stands in the window, as the visitor sees it. The page is the gate's own scroll area, so the window is its
 * host element, and the content is what each part of the page draws, so a read does not depend on how the page groups them. Read it
 * after `drawn`.
 */
export async function placed (page: Page): Promise<Placed> {
  return page.evaluate(() => {
    const host = document.querySelector('orivon-gate') as HTMLElement
    const root = host.shadowRoot as ShadowRoot
    const area = host.getBoundingClientRect()
    const parts = [...root.querySelectorAll('.brand, main.card')].filter((node) => node.getClientRects().length > 0).map((node) => node.getBoundingClientRect())
    const start = Math.min(...[...root.querySelectorAll('.brand, main.card')].map((node) => node.getBoundingClientRect().top)) - area.top
    const top = Math.min(...parts.map((part) => part.top)) - area.top
    const bottom = Math.max(...parts.map((part) => part.bottom)) - area.top
    const left = Math.min(...parts.map((part) => part.left)) - area.left
    const right = Math.max(...parts.map((part) => part.right)) - area.left
    return {
      top, bottom, left, right, height: bottom - top, width: right - left, middle: (top + bottom) / 2, start,
      window: { width: host.clientWidth, height: host.clientHeight },
      scroll: { top: host.scrollTop, height: host.scrollHeight, sideways: host.scrollWidth > host.clientWidth },
      padding: parseFloat(getComputedStyle(root.querySelector('.page') as Element).paddingTop)
    }
  }) as Promise<Placed>
}

/** A computed style of a node inside the gate, by selector, optionally of a pseudo-element. */
export async function styleOf (page: Page, selector: string, properties: string[], pseudo?: string): Promise<Record<string, string>> {
  return page.evaluate(([css, names, after]: [string, string[], string | null]) => {
    const host = document.querySelector('orivon-gate')
    const node = css === ':host' ? host : host?.shadowRoot?.querySelector(css)
    if (node === null || node === undefined) return {}
    const style = getComputedStyle(node, after)
    return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name)]))
  }, [selector, properties, pseudo ?? null])
}

/**
 * Presses the control with `data-id` or the tool with a class, as a visitor does, and returns once the click is made. It does not wait
 * for what the browser does with a link afterwards: for `orivon:` there is no program to handle it, the navigation never commits, and
 * the driver would wait for it until the click times out. A test waits for the state it names.
 */
export async function press (page: Page, name: string): Promise<void> {
  await page.locator(`orivon-gate [data-id="${name}"], orivon-gate .${name}`).first().click({ timeout: 30000, noWaitAfter: true })
}

/** Sleeps in the test, for waits that are the thing under test. */
export const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

/** The parts of a CSS colour as the browser computes it: `rgb(r, g, b)` or `rgba(r, g, b, a)`. */
function channels (colour: string): number[] {
  const found = /rgba?\(([^)]+)\)/.exec(colour)
  if (found === null) throw new Error(`not a computed colour: ${colour}`)
  return (found[1] as string).split(/[ ,/]+/).filter((part) => part !== '').slice(0, 3).map(Number)
}

const light = (value: number): number => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }

/** WCAG contrast between two computed colours. */
export function contrast (one: string, other: string): number {
  const [a, b] = [one, other].map((colour) => { const [r, g, bl] = channels(colour) as [number, number, number]; return 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(bl) }) as [number, number]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/**
 * What a picture holds: its commonest colour (the background) and the strongest contrast any considerable run of other pixels has
 * with it, so a glyph that is drawn in the colour of its background shows as a contrast of 1. The picture is read in a blank page of
 * the same browser, which draws it on a canvas.
 */
export async function spread (page: Page, png: Buffer): Promise<{ background: string, farthest: number, colours: number }> {
  const scratch = await page.context().newPage()
  try {
    const found = await scratch.evaluate(async (data: string) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d') as CanvasRenderingContext2D
      context.drawImage(image, 0, 0)
      const bytes = context.getImageData(0, 0, canvas.width, canvas.height).data
      const counts = new Map<string, number>()
      for (let at = 0; at < bytes.length; at += 4) {
        const key = `${String(bytes[at])},${String(bytes[at + 1])},${String(bytes[at + 2])}`
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      return [...counts.entries()].sort((first, second) => second[1] - first[1]).slice(0, 12)
    }, png.toString('base64')) as Array<[string, number]>
    const [top] = found as [[string, number]]
    const background = `rgb(${top[0].split(',').join(', ')})`
    let farthest = 1
    for (const [key, count] of found.slice(1)) if (count >= 4) farthest = Math.max(farthest, contrast(background, `rgb(${key.split(',').join(', ')})`))
    return { background, farthest, colours: found.length }
  } finally {
    await scratch.close()
  }
}

export interface Seen { line: string, at: number, controls: string[] }

/**
 * A script that makes the page record each change of the gate's status line, with the time it first showed and the controls that
 * went with it (`!` marks one held down), and the time of every click, taken before the page can act on it. It watches the gate's own shadow root from the moment it is made. A state that lasts
 * 2.5 s is easily missed by a test that asks the browser about it from outside, on a machine that is busy; the page itself is not. The
 * script runs again, in the same document, in an engine whose driver injects it after a navigation that failed: it does nothing then.
 */
export const RECORD_LINES = 'if (!window.__seen) { window.__seen = []; window.__clicks = []; window.addEventListener("click", () => { window.__clicks.push(Math.round(performance.now())) }, true); const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (init) { const root = attach.call(this, init); new MutationObserver(() => { const node = root.querySelector(".line"); if (!node) return; const controls = [...root.querySelectorAll(".actions > *")].map((control) => control.getAttribute("data-id") + (control.getAttribute("aria-disabled") === "true" ? "!" : "")); const last = window.__seen[window.__seen.length - 1]; if (last === undefined || last.line !== node.textContent || last.controls.join() !== controls.join()) window.__seen.push({ line: node.textContent, at: Math.round(performance.now()), controls }) }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true }); return root } }'

/** What `RECORD_LINES` has recorded. */
export async function seen (page: Page): Promise<Seen[]> {
  return page.evaluate(() => (window as unknown as { __seen: Seen[] }).__seen)
}

/** The times of the clicks `RECORD_LINES` has recorded, on the same clock as the changes it recorded. */
export async function clicks (page: Page): Promise<number[]> {
  return page.evaluate(() => (window as unknown as { __clicks: number[] }).__clicks)
}
