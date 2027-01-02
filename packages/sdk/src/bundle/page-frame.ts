// The page of a frame that is written in the page that holds the frame (in its `srcdoc`, or in a `data:` address of its `src`), read for what the policy of the page that
// holds it refuses. That page is under the same policy, so a script with its text in it and an `on...=` attribute do not run in it. Of a `data:` address the classic
// scripts are moved into files (`page-data-frame.ts`); nothing moves the rest.
// Only what a browser does the moment it reads the page counts: a script that names a file, a block of data, an import map, the content of a `<template>` and a
// `javascript:` address are not read here. The frames of that page are read in turn, FRAME_DEPTH frames deep: a page nested deeper is not read, and says nothing.
import type { FrameThing } from '../words.ts'
import { readDataPage } from './page-data.ts'
import { eventOf } from './page-handlers.ts'
import { readPage } from './page-read.ts'
import type { PageElement } from './page-read.ts'
import { holdsCode, namesDataAddress } from './page-script.ts'

/** How many frames deep a frame's page is read: the page of a frame in the page of a frame is the second. */
export const FRAME_DEPTH = 8

export interface FrameRead {
  /** Where the frame's page is written: its `srcdoc`, which a browser reads before any `src`, or a `data:` address of its `src`. */
  where: 'srcdoc' | 'data'
  /** What the page, and the page of each frame in it, holds that the policy refuses, once each, in the order a warning names them. */
  things: FrameThing[]
  /** Whether some of it is in a frame inside the frame. */
  inside: boolean
}

const THINGS: readonly FrameThing[] = ['script', 'handler', 'data script', 'object']
const blank = (value: string | undefined): boolean => (value ?? '').trim() === ''

/** The element, when it is an `<object>` with a `data` or an `<embed>` with a `src`: the policy refuses every one, the site's own files included. */
export function refusedObject (element: PageElement): 'object' | 'embed' | undefined {
  if (!element.html) return undefined
  if (element.name === 'object' && !blank(element.attrs.get('data'))) return 'object'
  if (element.name === 'embed' && !blank(element.attrs.get('src'))) return 'embed'
  return undefined
}

/** Whether a frame's `sandbox` leaves out `allow-scripts`: the page then runs no script, and neither does a page of a frame inside it. */
function runsNoScript (frame: PageElement): boolean {
  const sandbox = frame.attrs.get('sandbox')
  return sandbox !== undefined && !sandbox.split(/[\t\n\f\r ]+/).some((token) => token.toLowerCase() === 'allow-scripts')
}

/** The page written in a frame, and where: its `srcdoc` when it has one, else the page of a `data:` address of its `src`. */
function pageOfFrame (frame: PageElement): { where: 'srcdoc' | 'data', text: string } | undefined {
  const srcdoc = frame.attrs.get('srcdoc')
  if (srcdoc !== undefined) return { where: 'srcdoc', text: srcdoc }
  const address = frame.attrs.get('src')
  const text = address === undefined ? undefined : readDataPage(address)
  return text === undefined ? undefined : { where: 'data', text }
}

/** What the page `written` in `frame`, whose depth is `depth`, holds, with the frames in it: `scripts` is false when a frame that holds it runs no script. */
function readInto (frame: PageElement, written: string, scripts: boolean, depth: number, found: Set<FrameThing>, deep: { inside: boolean }): void {
  const runs = scripts && !runsNoScript(frame)
  const add = (thing: FrameThing): void => {
    found.add(thing)
    if (depth > 1) deep.inside = true
  }
  for (const element of readPage(written).elements) {
    // An HTML script that is never closed is run by no browser, whatever it names.
    const closed = !(element.html && element.name === 'script' && element.close === undefined)
    if (runs && closed && holdsCode(element)) add('script')
    if (runs && closed && namesDataAddress(element)) add('data script')
    if (runs) for (const [name, value] of element.attrs) if (eventOf(name) !== undefined && value.trim() !== '') add('handler')
    if (refusedObject(element) !== undefined) add('object')
    if (element.html && element.name === 'iframe' && depth < FRAME_DEPTH) {
      const inner = pageOfFrame(element)
      if (inner !== undefined) readInto(element, inner.text, runs, depth + 1, found, deep)
    }
  }
}

/** What the page written in `frame`, an `<iframe>`, holds that the policy refuses; undefined when no page is written in it or it holds none. */
export function readFrame (frame: PageElement): FrameRead | undefined {
  const written = pageOfFrame(frame)
  return written === undefined ? undefined : readFrameText(frame, written.where, written.text)
}

/** What the page `text`, written in `frame` at `where`, holds that the policy refuses; undefined when it holds none. */
export function readFrameText (frame: PageElement, where: FrameRead['where'], text: string): FrameRead | undefined {
  const found = new Set<FrameThing>()
  const deep = { inside: false }
  readInto(frame, text, true, 1, found, deep)
  const things = THINGS.filter((thing) => found.has(thing))
  return things.length === 0 ? undefined : { where, things, inside: deep.inside }
}
