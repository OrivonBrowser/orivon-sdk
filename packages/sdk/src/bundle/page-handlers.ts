// The `on...=` attributes of a page: which names are event handlers, and the one file per page that sets them again once the page is read.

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
  /** The attribute's text, which is the body of the function a browser makes of it. */
  code: string
}

/** The marker attribute that ties a listener to the element that held the attribute. */
export const MARKER = 'data-orivon-on'

/** The one name on `window` where the recorder leaves what it kept for the handlers file. */
export const RECORDER_NAME = '__orivonEarlyEvents'

/**
 * The events the recorder keeps for the handlers file: the ones a resource or a media element fires by itself while the page is read, so before the file at
 * the end of the body can listen for them. A load or an error does not bubble, so a listener on the document in the capture phase is the one place that hears
 * every element's, whatever it is. By the HTML standard, an element fires on its own:
 *
 *   - `load` and `error`: the resource of an image, a script, a style sheet or a preload link, an iframe, an object, an embed, a track or an SVG image.
 *   - for a media element, as its resource is selected and loaded: `loadstart`, `suspend`, `abort`, `emptied`, `stalled`, `loadedmetadata`, `loadeddata`,
 *     `canplay`, `canplaythrough` and `durationchange`; and, as an element that plays by itself starts and ends: `play`, `playing`, `waiting` and `ended`.
 *
 * Left out: an event a person starts (`click`, `input`, `submit`, `keydown`: a person cannot be quicker than the page, and a replayed click has had its
 * default action already); `progress` and `timeupdate`, which repeat for as long as a resource loads or plays, so the next one says what a missed one
 * would have and a recorder nobody takes would keep them without end; `seeking`, `seeked`, `pause`, `ratechange`, `volumechange` and `resize`, which a
 * script or a person asks for; and what no resource fires (`toggle` of an open `<details>`, the `focus` of an autofocus control, the events of animations).
 */
export const EARLY_EVENTS: readonly string[] = [
  'load', 'error', 'abort', 'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange',
  'play', 'playing', 'waiting', 'ended'
]

/** Whether a row stands for an event that the recorder keeps for it: one of an element, never of the window, whose handler a window event of `<body>` is. */
export const isEarly = (row: HandlerRow): boolean => !row.window && EARLY_EVENTS.includes(row.event)

/** Whether an element of this name fires none of the events the recorder keeps by itself: `<html>` and `<head>` are neither a resource nor a media element. */
export const firesNothing = (tag: string): boolean => tag === 'html' || tag === 'head'

/** What a browser does with the result of an event handler: the event is cancelled when it is false, and nothing else is done with it. */
const CALL = `  // Runs a row's function as a browser runs an event handler: this is the element, and a result of false cancels the event.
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

/** What the file keeps for the replay: the rows it attached, as a list, and how it tells the page of an error a handler threw. */
const KEEP = `  // The rows that were attached, for the events the recorder kept.
  var attached = [];
  // The page's own to hear, as when a browser runs the attribute; it must not stop the rows that follow.
  function report (error) {
    if (typeof window.reportError === 'function') window.reportError(error);
    else setTimeout(function () { throw error; }, 0);
  }
`

/**
 * What the file does with the events the recorder kept, once every row is attached: the recorder stops first, so an event a handler fires from here on is heard
 * by the row it is for and is never kept, and each kept event runs the row attached for its element and type, in the order they fired.
 */
const REPLAY = `  var recorder = window.${RECORDER_NAME};
  if (recorder) {
    recorder.stop();
    delete window.${RECORDER_NAME};
    recorder.events.forEach(function (event) {
      for (var i = 0; i < attached.length; i++) {
        var held = attached[i];
        if (held.target !== event.target || held.row[1] !== event.type) continue;
        // A handler that detached itself, or that a script of the page replaced, as the browser would have it, is not run again.
        if (!held.property || held.target['on' + event.type] === held.row[3]) {
          try { call(held.row, held.target, event); } catch (error) { report(error); }
        }
        return;
      }
    });
  }
`

/** The parameters of the function a browser makes of an attribute: the window's error handler has five, every other has the event. */
const parametersOf = (row: HandlerRow): string => (row.window && row.event === 'error' ? 'event, source, lineno, colno, error' : 'event')

/**
 * The file that sets every row of a page once the page is read, as a browser had set its attribute: `this`, `event`, the result a handler returns and a later
 * assignment to the property work as they did; the attribute's scope chain (`document`, the form and the element as bare names) is not kept.
 *
 *   - A row of an element becomes the element's own event handler (`element.onclick = function`), with no wrapper, so a browser applies its rules to it:
 *     `this.onerror = null` inside it detaches it, and a function a script assigns later replaces it. When a script of the page assigned a function before
 *     this file ran (which, by a browser's rules, replaced the attribute's handler), the row is left alone; when the element has no property of that name, or
 *     it reads neither null nor a function (a form's control of that name), the row is attached as a listener. What the file cannot tell: a null a script set
 *     on purpose before it ran is a property no script touched, so that row is attached.
 *   - A row of the window (`<body onload>`) stays a listener: the head may have assigned `window.onload` before the body was read and the body may assign it
 *     after, which a file at the end of the body cannot tell, and a listener loses neither. It cannot tell either which of the window's handlers a browser would
 *     have kept. What a listener returns is treated as a browser treats the window's: see `CALL_WINDOW`.
 *
 * A page that loads the recorder (`recorded`: it holds a row for an event of `EARLY_EVENTS` on an element that can fire one) has the replay too: when every row
 * is on, the recorder stops and its name goes from the window, then each event it kept runs the function of the row attached for its element and type, in the
 * order the events fired. An event is then either kept and replayed or heard, never both and never neither: every listener and property is on before the first
 * replay, so an event a replayed handler fires is heard, and the recorder is stopped before it, so that event is not kept; an event that fired before the file
 * was kept and runs once. A row that was not attached is never replayed, and one attached as a property runs only while the property still holds its function.
 */
export function listenerFile (page: string, rows: readonly HandlerRow[], recorded: boolean = rows.some(isEarly)): string {
  const list = rows.map((row) => `    [${String(row.id)}, ${JSON.stringify(row.event)}, ${String(row.window)}, function (${parametersOf(row)}) {\n${row.code}\n    }]`).join(',\n')
  const special = rows.some((row) => row.window && (row.event === 'error' || row.event === 'beforeunload'))
  return `// The on... attributes of ${page}, set on the elements marked ${MARKER}.
(function () {
  var rows = [
${list}
  ];
${special ? CALL_WINDOW : CALL}${recorded ? KEEP : ''}  // An element's row becomes its own event handler, as its attribute was; it is a listener for the window and for an element whose property of that name is
  // missing or reads neither null nor a function (a form's control of that name), and it is left alone when a script of the page set a function already.
  rows.forEach(function (row) {
    var name = 'on' + row[1];
    function run (event) { call(row, this, event); }
    var targets = row[2] ? [window] : document.querySelectorAll('[${MARKER}="' + row[0] + '"]');
    for (var i = 0; i < targets.length; i++) {
      var target = targets[i];
      var current = !row[2] && name in target ? target[name] : undefined;
      if (typeof current === 'function') continue;
      if (current === null) target[name] = row[3];
      else target.addEventListener(row[1], run);${recorded ? '\n      attached.push({ target: target, row: row, property: current === null });' : ''}
    }
  });
${recorded ? REPLAY : ''}})();
`
}
