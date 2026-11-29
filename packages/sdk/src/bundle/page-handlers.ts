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

/**
 * The file that attaches every row as a listener once the page is read: `this`, `event` and `return false` are kept, the attribute's scope chain is not.
 *
 * A `load` handler on a style sheet link or an image runs once for each load of the element. The file may run after a load, so a load the element
 * already holds is called at once, and the event of that same load, when it has not been dispatched yet, is skipped: a load is told by what the
 * element holds for it (a style sheet is another object at every load, an image has the address it loaded), never by time. A later load holds
 * another sheet or address, so its event runs the handler. An image reloaded from the very address its first load came from, when that first
 * load's event had been dispatched before the file ran, is not told apart from it, and its event is skipped once.
 */
export function listenerFile (page: string, rows: readonly HandlerRow[]): string {
  const list = rows.map((row) => `    [${String(row.id)}, ${JSON.stringify(row.event)}, ${String(row.window)}, function (event) {\n${row.code}\n    }]`).join(',\n')
  return `// The on... attributes of ${page}, attached to the elements marked ${MARKER}.
(function () {
  var rows = [
${list}
  ];
  // What an element holds for the load it has finished: its style sheet (another object at every load), or its image's address; null while it holds none.
  function loadOf (target) {
    if (target.sheet != null) return target.sheet;
    if (target.complete === true && target.naturalWidth > 0) return target.currentSrc;
    return null;
  }
  // The file may run after a load: the load held now is called at once, and its event, if it is still to come, is skipped. A later load runs the handler.
  function listenToLoad (target, run) {
    var called = loadOf(target);
    target.addEventListener('load', function (event) {
      var sameLoad = called !== null && loadOf(target) === called;
      called = null;
      if (!sameLoad) run.call(target, event);
    });
    if (called !== null) run.call(target, new Event('load'));
  }
  rows.forEach(function (row) {
    function run (event) {
      if (row[3].call(this, event) === false) event.preventDefault();
    }
    var targets = row[2] ? [window] : document.querySelectorAll('[${MARKER}="' + row[0] + '"]');
    for (var i = 0; i < targets.length; i++) {
      if (row[1] === 'load' && !row[2]) listenToLoad(targets[i], run);
      else targets[i].addEventListener(row[1], run);
    }
  });
})();
`
}
