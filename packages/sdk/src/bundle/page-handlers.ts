// The `on...=` attributes of a page: which names are event handlers, what a row is (one attribute's code with its event), the marker an element carries for its rows,
// and the checks and the text a row's function is written with into the early file (`page-early.ts`), which holds every row of a page.
import { createHash } from 'node:crypto'
import { compileFunction } from 'node:vm'
import type { PageElement } from './page-read.ts'

/** The event handler content attributes of HTML, SVG animation and the touch, pointer and clipboard events a page may name. */
const EVENTS = new Set((
  'abort afterprint animationcancel animationend animationiteration animationstart auxclick beforecopy beforecut beforeinput beforematch beforepaste ' +
  'beforeprint beforetoggle beforeunload begin blur cancel canplay canplaythrough change click close command contextlost contextmenu ' +
  'contextrestored copy cuechange cut dblclick drag dragend dragenter dragleave dragover dragstart drop durationchange emptied end ended ' +
  'error focus focusin focusout formdata fullscreenchange fullscreenerror gotpointercapture hashchange input invalid keydown keypress keyup ' +
  'languagechange load loadeddata loadedmetadata loadstart lostpointercapture message messageerror mousedown mouseenter mouseleave ' +
  'mousemove mouseout mouseover mouseup mousewheel offline online pagehide pagereveal pageshow pageswap paste pause play playing ' +
  'pointercancel pointerdown pointerenter pointerleave pointermove pointerout pointerover pointerrawupdate pointerup popstate progress ' +
  'ratechange rejectionhandled repeat reset resize scroll scrollend securitypolicyviolation seeked seeking select selectionchange selectstart ' +
  'slotchange stalled storage submit suspend timeupdate toggle touchcancel touchend touchmove touchstart transitioncancel transitionend ' +
  'transitionrun transitionstart unhandledrejection unload volumechange waiting wheel'
).split(' '))

/** What `<body>` and `<frameset>` hand to the window: their `onload` is the window's, not the element's. */
const WINDOW_EVENTS = new Set((
  'afterprint beforeprint beforeunload blur error focus hashchange languagechange load message messageerror offline online pagehide ' +
  'pagereveal pageshow pageswap popstate rejectionhandled resize scroll storage unhandledrejection unload'
).split(' '))

/** The event an attribute name stands for (`onclick` is `click`), or undefined when the name is no event handler. */
export function eventOf (attribute: string): string | undefined {
  if (!attribute.startsWith('on')) return undefined
  const event = attribute.slice(2)
  return EVENTS.has(event) ? event : undefined
}

/** How many characters the longest `on...=` attribute name has: how far back from the end of a name a reader looks for where it starts. */
export const LONGEST_EVENT_ATTRIBUTE = 2 + Math.max(...[...EVENTS].map((event) => event.length))

/**
 * The names of the `on...=` attributes, with code, that `<body>` or `<html>` holds and the page's text gives no place: a browser makes one `<body>` and one `<html>`, and the
 * attributes of a later `<body>` or `<html>` tag, or of a `<body>` tag written behind content that had opened the body, are merged into the element it made first. The reader
 * reports such an attribute with its value and no span, so nothing can take it out of the text, and it is never a row: it is said, and stays where it is written. No other element
 * is given an attribute by a later tag: one the parser makes again (a formatting element that a `<p>` closes) has no tag of its own, and its attributes are those of the first.
 */
export const lateHandlers = (element: Pick<PageElement, 'name' | 'html' | 'attrs' | 'spans'>): string[] =>
  element.html && (element.name === 'body' || element.name === 'html')
    ? [...element.attrs].filter(([name, value]) => eventOf(name) !== undefined && value.trim() !== '' && !element.spans.has(name)).map(([name]) => name)
    : []

/**
 * The names of the `on...=` attributes, with code, that the page writes more than once for an element, the first of which has its place in the text: a browser keeps that first and
 * drops the rest, so a row made of it would leave the text of the next in the tag, to be read as the attribute. It is never a row: it stays where it is written and is said. One that
 * `lateHandlers` names is said as that, and one with no code is no handler at all.
 */
export const repeatedHandlers = (element: Pick<PageElement, 'attrs' | 'spans' | 'again'>): string[] =>
  element.again.filter((name) => (element.attrs.get(name) ?? '').trim() !== '' && element.spans.has(name))

/** Whether `<tag onevent>` is a handler of the window, which a listener on the element would never hear. */
export const isWindowEvent = (tag: string, event: string): boolean => (tag === 'body' || tag === 'frameset') && WINDOW_EVENTS.has(event)

export interface HandlerRow {
  /** The value of the `onorivon` attribute of the elements that held it (`markerOf` the rows of one element). */
  marker: string
  event: string
  window: boolean
  /** The attribute's text, which is the body of the function a browser makes of it, and the one value of a row that is written into a file as code. */
  code: string
}

/**
 * The marker attribute that ties an element to its rows. It is named `on...` so that whatever removes the handlers of a page from HTML (a sanitizer, `setHTML`) removes the marker
 * with them, and it is no event handler: no element has a property of that name, so an engine never compiles it, the policy never refuses it, and `eventOf` takes it for no event, so
 * that no reader of `on...=` attributes takes it for code.
 */
export const MARKER = 'onorivon'

/**
 * The marker of an element that held `rows`, in the order of its attributes: the first 16 hex digits of the SHA-256 of each row's event, whether it is the window's and its code,
 * joined by line feeds. It is made from the rows and from nothing else, so the same attributes give the same marker on every page of every build, and a file that holds a
 * marker sets a row on an element only where the element's attributes were those very ones.
 */
export const markerOf = (rows: readonly Pick<HandlerRow, 'event' | 'window' | 'code'>[]): string =>
  createHash('sha256').update(rows.map((row) => `${row.event}\0${row.window ? '1' : '0'}\0${row.code}`).join('\n'), 'utf8').digest('hex').slice(0, 16)

/** The parameters of the function a browser makes of an attribute: the window's error handler has five, every other has the event. */
export const parametersOf = (row: Pick<HandlerRow, 'event' | 'window'>): string => (row.window && row.event === 'error' ? 'event, source, lineno, colno, error' : 'event')

/**
 * Whether a browser can compile the code of an attribute as the body of the function it makes of it, with the parameters its kind takes. The code is compiled and never
 * run: `compileFunction` parses the text as the body of a function and gives the function back without calling it, so a page's code is read and no line of it is executed.
 * A value that does not parse as a body alone (a `}`, a string never closed, a `${...}` or `<%= %>` a tool left in, one written to close the function a row is written in) is
 * one no browser runs, and in a file it would stop every other row or run when the file loads.
 */
export function compiles (row: Pick<HandlerRow, 'event' | 'window' | 'code'>): boolean {
  try {
    compileFunction(row.code, parametersOf(row).split(', '))
    return true
  } catch (error) {
    if ((error as { name?: unknown }).name === 'SyntaxError') return false
    throw error
  }
}

/**
 * A page's name as the first line of a file writes it. The name is a file name or, in `dev`, the decoded path of a request, so it may hold anything, and JavaScript ends a
 * `//` comment at a line feed, a carriage return, U+2028 and U+2029, and starts one over the rest of a line at `<!--`: written as it is, a name could run code in the file.
 * `encodeURIComponent` leaves letters, digits and `- _ . ! ~ * ' ( )` and writes every other character as `%` and hex, so the text holds no line end and no `<`, and it reads as the name.
 */
export const nameInComment = (page: string): string => encodeURIComponent(page)

/**
 * The rows as the argument list of the file's own function holds them: the element's marker, the event, whether it is the window's, and the function the attribute's text
 * makes. An argument is evaluated where the call is, at the top level of the script, so no name the file declares stands between a row's code and the page's globals.
 */
export const rowList = (rows: readonly HandlerRow[]): string =>
  rows.map((row) => `    [${JSON.stringify(row.marker)}, ${JSON.stringify(row.event)}, ${String(row.window)}, function (${parametersOf(row)}) {\n${row.code}\n    }]`).join(',\n')
