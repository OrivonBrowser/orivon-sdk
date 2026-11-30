// What the cases of the early file's marker tests (`page-early-marker.test.ts`, `page-early-edges.test.ts`) have in common: a page as `build` writes it with its early file run
// in the stand, the page read to its end, the change a library's morph makes to an element, and the first page of the review's morph.
import { StandPage, written } from './page-stand-page.ts'
import type { Stand } from './page-stand.ts'

export const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>
export const say = (letter: string): string => `siteMark('${letter}')`

/** A page as `build` writes it, its early file run in a stand whose handlers write the letters they are given. */
export function started (html: string): { page: StandPage, letters: string[], markers: string[] } {
  const files = written(html)
  const page = new StandPage()
  const letters: string[] = []
  page.globals.siteMark = (letter: string): void => { letters.push(letter) }
  page.runScript(files.early)
  return { page, letters, markers: files.markers }
}

/** The page read to its end and loaded: what is added after this is a script's. */
export function finish (page: StandPage): void {
  page.script(() => undefined)
  page.readParsed()
  page.loaded()
}

/** What idiomorph's `syncNodeFrom` and morphdom's `morphAttrs` do to an element kept in place: every attribute of the next one set where it differs, those it lacks removed. */
export function morph (live: Stand, next: Stand): void {
  for (const [name, value] of next.attributes) if (live.getAttribute(name) !== value) live.setAttribute(name, value)
  for (const name of [...live.attributes.keys()]) if (!next.attributes.has(name)) live.removeAttribute(name)
}

/** The first page of the review's morph: a button with a handler and, in a template, the next page's button. */
export const buttons = (live: string, next: string): string =>
  `<body><button${live === '' ? '' : ` onclick="${live}"`}>live</button><template><button${next === '' ? '' : ` onclick="${next}"`}>next</button></template></body>`
