// The `on...=` attributes of a page: which names are event handlers, and the one file per page that attaches them as listeners.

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

/** What the file does with the events the recorder kept: each is run once, as its element's row is attached, before any later event is heard. */
const REPLAY = `  // What the recorder kept of the events that fired before this file ran; nothing when it did not run.
  var recorder = window.${RECORDER_NAME};
  var kept = recorder ? recorder.events : [];
  // The events kept for this element of this type, in the order they fired, taken out of the list.
  function taken (target, type) {
    var mine = [];
    for (var i = 0; i < kept.length;) {
      if (kept[i].target === target && kept[i].type === type) mine.push(kept.splice(i, 1)[0]);
      else i++;
    }
    return mine;
  }
  // The page's own to hear, as when a browser runs the attribute; it must not stop the rows that follow.
  function report (error) {
    if (typeof window.reportError === 'function') window.reportError(error);
    else setTimeout(function () { throw error; }, 0);
  }
  // The listener goes on first, so an event a replayed handler fires at its own element is heard once and never kept for a replay.
  function attach (target, type, run) {
    var early = taken(target, type);
    target.addEventListener(type, run);
    early.forEach(function (event) {
      try { run.call(target, event); } catch (error) { report(error); }
    });
  }
`

/** Once every row is attached the recorder has nothing more to keep: it stops, and its name goes from the window. */
const STOP = `  if (recorder) {
    recorder.stop();
    delete window.${RECORDER_NAME};
  }
`

/**
 * The file that attaches every row as a listener once the page is read: `this`, `event` and `return false` are kept, the attribute's scope chain is not.
 *
 * A page that holds a row for an event of `EARLY_EVENTS` has the recorder's script tag ahead of the first such element, and the file replays what the
 * recorder kept: as it attaches the listener of a row to an element it runs the handler once for each event of that type the element fired before, in the order
 * they fired and with the event itself, then, when every row is attached, stops the recorder and takes its name off the window. An event is then either kept and
 * replayed or heard by the listener, never both and never neither. A page with no such row has none of this in its file.
 */
export function listenerFile (page: string, rows: readonly HandlerRow[]): string {
  const list = rows.map((row) => `    [${String(row.id)}, ${JSON.stringify(row.event)}, ${String(row.window)}, function (event) {\n${row.code}\n    }]`).join(',\n')
  const early = rows.some(isEarly)
  return `// The on... attributes of ${page}, attached to the elements marked ${MARKER}.
(function () {
  var rows = [
${list}
  ];
${early ? REPLAY : ''}  rows.forEach(function (row) {
    function run (event) {
      if (row[3].call(this, event) === false) event.preventDefault();
    }
    var targets = row[2] ? [window] : document.querySelectorAll('[${MARKER}="' + row[0] + '"]');
    for (var i = 0; i < targets.length; i++) ${early ? 'attach(targets[i], row[1], run)' : 'targets[i].addEventListener(row[1], run)'};
  });
${early ? STOP : ''}})();
`
}
