// The `on...=` attributes of a page: which names are event handlers, which of them are for the early file (`page-early.ts`), and the handlers file, which sets the
// others once the body is read and tells the early file when it has been.
import { compileFunction } from 'node:vm'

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

/** Whether `<tag onevent>` is a handler of the window, which a listener on the element would never hear. */
export const isWindowEvent = (tag: string, event: string): boolean => (tag === 'body' || tag === 'frameset') && WINDOW_EVENTS.has(event)

export interface HandlerRow {
  /** The number in the `data-orivon-on` attribute of the element that held it. */
  id: number
  event: string
  window: boolean
  /** The attribute's text, which is the body of the function a browser makes of it, and the one value of a row that is written into a file as code. */
  code: string
}

/** The marker attribute that ties a listener to the element that held the attribute. */
export const MARKER = 'data-orivon-on'

/** The event the handlers file dispatches on the document when the body has been read, which the early file listens for: a name no page uses, written here and nowhere else. */
export const READ_EVENT = 'orivon-body-read'

/**
 * Whether nothing can stand ahead of an element of this name. The early file's tag stands ahead of the first element that holds a row, and a script ahead of `<html>`
 * is ahead of the document, while one ahead of `<head>` makes the parser put the page's own `<head>` tag away, with its attributes: a row of either is the handlers
 * file's, set once the body is read.
 */
export const noPlaceAhead = (tag: string): boolean => tag === 'html' || tag === 'head'

/**
 * Whether a row is for the early file: one of an element, whatever its event, that something can stand ahead of. A click or an input is as quick as a script that
 * fires it while the page is read, and the file at the end of the body is not, so every such row is the early file's, which listens on the document in the capture
 * phase for as long as the page lives and sets a row as the first event of its type passes the element or one inside it. A row of the window (`<body onload>`) is a
 * listener of the handlers file, with the standard's result rules.
 */
export const isEarly = (row: HandlerRow, tag: string): boolean => !row.window && !noPlaceAhead(tag)

/** What a browser does with the result of an event handler: the event is cancelled when it is false, and nothing else is done with it. */
export const CALL = `  // Runs a row's function as a browser runs an event handler: this is the element, and a result of false cancels the event.
  function call (row, target, event) {
    if (row[3].call(target, event) === false) event.preventDefault();
  }
`

/** The same, for a page that holds a handler of the window's error or beforeunload, which a browser treats by rules of their own. */
const CALL_WINDOW = `  // Runs a row's function as a browser runs an event handler: this is the element, and a result of false cancels the event. For the window's error event the
  // function is called with the message, the file, the line, the column and the error, and true cancels; for the window's beforeunload event (a BeforeUnloadEvent,
  // whose returnValue is a string) a result that is not null or undefined cancels it and, when no other listener gave one, is the text the person is asked with,
  // and a result is never false there, since a browser makes it a string or null.
  function call (row, target, event) {
    if (row[2] && row[1] === 'error' && typeof ErrorEvent === 'function' && event instanceof ErrorEvent) {
      if (row[3].call(target, event.message, event.filename, event.lineno, event.colno, event.error) === true) event.preventDefault();
      return;
    }
    var value = row[3].call(target, event);
    if (row[2] && row[1] === 'beforeunload') {
      if (typeof event.returnValue === 'string' && value !== null && value !== undefined) {
        event.preventDefault();
        if (event.returnValue === '') event.returnValue = String(value);
      }
    } else if (value === false) event.preventDefault();
  }
`

/** What both files do to set one row on one target: it is the function a browser keeps for an event handler, unless the target cannot hold one. */
export const SET = `  // An element's row becomes its own event handler, as its attribute was; it is a listener for the window and for an element whose property of that name is
  // missing or reads neither null nor a function (a form's control of that name), and it is left alone when a script of the page set a function already.
  function set (row, target) {
    var name = 'on' + row[1];
    var current = !row[2] && name in target ? target[name] : undefined;
    if (typeof current === 'function') return;
    if (current === null) target[name] = row[3];
    else target.addEventListener(row[1], function (event) { call(row, this, event); });
  }
`

/** The parameters of the function a browser makes of an attribute: the window's error handler has five, every other has the event. */
const parametersOf = (row: Pick<HandlerRow, 'event' | 'window'>): string => (row.window && row.event === 'error' ? 'event, source, lineno, colno, error' : 'event')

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
 * The rows as the argument list of a file's own function holds them: the element's number, the event, whether it is the window's, and the function the attribute's text
 * makes. An argument is evaluated where the call is, at the top level of the script, so no name the file declares stands between a row's code and the page's globals.
 */
export const rowList = (rows: readonly HandlerRow[]): string =>
  rows.map((row) => `    [${String(row.id)}, ${JSON.stringify(row.event)}, ${String(row.window)}, function (${parametersOf(row)}) {\n${row.code}\n    }]`).join(',\n')

/** What the handlers file does for the early file: one event on the document, which the early file listens for. */
const TELL = `document.dispatchEvent(new Event('${READ_EVENT}'));`

/**
 * The file that sets the rows of a page that are not for the early file once the page is read, as a browser had set its attribute: `this`, `event`, the result
 * a handler returns and a later assignment to the property work as they did; the attribute's scope chain (`document`, the form and the element as bare names)
 * is not kept. With `tellsEarlyFile` it also tells the early file the body has been read, with one event on the document, which is all it holds when it has no row.
 *
 *   - A row of an element (of `<html>` or `<head>`) becomes the element's own event handler (`element.onclick = function`), with no wrapper, so a browser applies
 *     its rules to it: `this.onerror = null` inside it detaches it, and a function a script assigns later replaces it. When a script of the page assigned a
 *     function before this file ran (which, by a browser's rules, replaced the attribute's handler), the row is left alone; when the element has no property of that
 *     name, or it reads neither null nor a function (a form's control of that name), the row is attached as a listener. What the file cannot tell: a null a script
 *     set on purpose before it ran is a property no script touched, so that row is attached.
 *   - A row of the window (`<body onload>`) stays a listener: the head may have assigned `window.onload` before the body was read and the body may assign it
 *     after, which a file at the end of the body cannot tell, and a listener loses neither. It cannot tell either which of the window's handlers a browser would
 *     have kept. What a listener returns is treated as a browser treats the window's: see `CALL_WINDOW`.
 *
 * An event that fired at an element of one of these rows before this file ran is missed: the rows of every other element are the early file's (`earlyFile`).
 */
export function listenerFile (page: string, rows: readonly HandlerRow[], tellsEarlyFile = false): string {
  const name = nameInComment(page)
  if (rows.length === 0 && tellsEarlyFile) return `// The body of ${name} has been read: the early file sets its rows on every element that is in the page.\n${TELL}\n`
  const special = rows.some((row) => row.window && (row.event === 'error' || row.event === 'beforeunload'))
  return `// The on... attributes of ${name}, set on the elements marked ${MARKER}${tellsEarlyFile ? ', and the event that tells the early file the body has been read' : ''}.
(function (rows) {
${special ? CALL_WINDOW : CALL}${SET}  rows.forEach(function (row) {
    var targets = row[2] ? [window] : document.querySelectorAll('[${MARKER}="' + row[0] + '"]');
    for (var i = 0; i < targets.length; i++) set(row, targets[i]);
  });
${tellsEarlyFile ? `  ${TELL}\n` : ''}})([
${rowList(rows)}
]);
`
}
