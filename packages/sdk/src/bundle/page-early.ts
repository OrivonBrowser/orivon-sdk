// The early file: the one file a page loads for its `on...=` attributes, in the head, which holds the rows of every element of the page, the window's, <html>'s and <head>'s
// included. The first early file a document loads makes one observer of the document for the document's life, and every later one (a library that merges the next page's head
// loads that page's) hands its rows to it. The observer is told each element the parser made, and each a script adds, before the next script of the page runs, and sets its
// rows, so the property a script reads is the handler and a listener it adds comes after it; the tag stands ahead of the page's own scripts, so its observer is the first and
// its listener at `readystatechange` runs first. Its listener on the document in the capture phase stays too, for what the observer never sees: an element of a shadow tree.
import { MARKER, nameInComment, rowList } from './page-handlers.ts'
import type { HandlerRow } from './page-handlers.ts'

/**
 * The text of the file for the `rows` of the elements of `page`, each marker's rows once however many elements carry it. A row is set on an element that carries its
 * marker and on no other, so markup of another page that enters this one gets a handler only where this page holds the very same row. A row of an element becomes its
 * event handler property, as its attribute made it, and is left alone when a script of the page set a function there first; a row of the window becomes the window's handler,
 * replacing one a script of the head set, and is replaced by one a script sets later, only when its element is the document's body and the document's parser made it, so an
 * element that carries the body's marker, and a body that enters the page after it was read, get the body's rows of an element and never a handler of the window. A row is set once on an element: a handler that took itself off, or that a script
 * set to null, is never set again. A copy a script puts in the page is set when that script ends, so what the script itself reads of the copy is as the browser made it. The
 * file leaves no name on the window, and puts one function on the document, under `Symbol.for('orivon.on')`, by which a later file hands over its rows.
 */
export function earlyFile (page: string, rows: readonly HandlerRow[]): string {
  return `// The on... attributes of ${nameInComment(page)}, set on each element marked ${MARKER} as it is read or put in the page.
(function (rows) {
  // The document's state is made by the first early file it loads and kept for its life. A later file (a library that merges the next page's head loads the next page's)
  // hands its rows to the function the first put on the document under this key, and does nothing else. A later version of this file whose function takes anything else
  // must use another key.
  var key = Symbol.for('orivon.on');
  if (typeof document[key] === 'function') {
    document[key](rows);
    return;
  }
  // The rows of each marker, and the events the rows of an element are for.
  var byMarker = new Map();
  var types = [];
  // Runs a row's function as a browser runs an event handler: this is the element, and a result of false cancels the event.
  function call (row, target, event) {
    if (row[3].call(target, event) === false) event.preventDefault();
  }
  // A row of the window (<body onload>) becomes the window's handler when its element is read, as its attribute made it, and only when that element is the document's body
  // (the <frameset> of a frameset page) and the document's parser made it: any other element that carries the body's marker, and a body that enters the page after it was
  // read (the next page's, swapped in by a library that visits pages), is given the body's rows of an element and never a handler of the window, as its attribute gives none
  // in Chromium and WebKit (Firefox sets the attribute's). The parser's body is the one read while the document is loading, which a document.write after the load makes
  // true again, and the one the search made when the page has just been read finds (reading), for a page whose last elements the observer is told of after readystatechange.
  // A body that enters between interactive and DOMContentLoaded is left alone when the observer was told of it, and set at the search made at DOMContentLoaded when it was
  // not told yet. A row of an element becomes its own event handler, unless a script of the page set a function already; it is a listener for an element whose property of
  // that name is missing or reads neither null nor a function (a form's control of that name).
  var reading = false;
  function set (row, target) {
    var name = 'on' + row[1];
    if (row[2]) {
      if (target === document.body && (reading || document.readyState === 'loading')) window[name] = row[3];
      return;
    }
    var current = name in target ? target[name] : undefined;
    if (typeof current === 'function') return;
    if (current === null) target[name] = row[3];
    else target.addEventListener(row[1], function (event) { call(row, this, event); });
  }
  // What was set, by element and row, so that a row is set once on an element, and a handler that took itself off, or that a script set to null, is never set again. A
  // WeakMap lets an element that leaves the page be collected; a copy of an element is another element.
  var done = new WeakMap();
  function once (row, target) {
    var kept = done.get(target);
    if (kept === undefined) {
      kept = new Set();
      done.set(target, kept);
    }
    var id = row[0] + ' ' + row[1];
    if (kept.has(id)) return;
    kept.add(id);
    set(row, target);
  }
  // The rows of one element that carries a marker the document holds: for the events of one type, or every row when none is given.
  function rowsOf (target, type) {
    var marker = typeof target.getAttribute === 'function' ? target.getAttribute('${MARKER}') : null;
    var list = marker === null ? undefined : byMarker.get(marker);
    if (list === undefined) return;
    list.forEach(function (row) {
      if (type === undefined || (row[1] === type && !row[2])) once(row, target);
    });
  }
  // An event passes the document in the capture phase before the listeners of its target, whether or not it bubbles, so the rows of its target and of each element that
  // holds it are set in time for the browser to run them for this very event. The path is the event's own: it holds the elements of an open shadow tree for an event
  // that leaves the tree, and none for one that stays in it or for an element of a closed tree. The listener is passive, so it never holds up a scroll or a touch.
  function hear (event) {
    var path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (path.length > 0) {
      for (var i = 0; i < path.length; i++) rowsOf(path[i], event.type);
    } else {
      for (var node = event.target; node; node = node.parentNode) rowsOf(node, event.type);
    }
  }
  // Every row of every marked element that is in the page.
  function sweep () {
    var marked = document.querySelectorAll('[${MARKER}]');
    for (var i = 0; i < marked.length; i++) rowsOf(marked[i]);
  }
  // The rows of an element a record names as added, and of the marked elements inside it: only what was added is looked at, so the cost of a page read or changed in many
  // steps is that of its elements and not of its elements once for each step.
  function take (node) {
    rowsOf(node);
    if (node.firstElementChild === null) return;
    var marked = node.querySelectorAll('[${MARKER}]');
    for (var i = 0; i < marked.length; i++) rowsOf(marked[i]);
  }
  // The elements a batch of records names as added, each once, and none that another element of the batch holds, since that one's search reaches it.
  function look (records) {
    var added = new Set();
    records.forEach(function (record) {
      for (var i = 0; i < record.addedNodes.length; i++) {
        if (record.addedNodes[i].nodeType === 1) added.add(record.addedNodes[i]);
      }
    });
    added.forEach(function (node) {
      if (!added.has(node.parentNode)) take(node);
    });
  }
  // The one observer of the document, for its life: the browser tells it what the parser made, and what a script added, before the next script runs and ahead of any observer
  // the page makes after this file.
  var observer = new MutationObserver(look);
  // Firefox and WebKit fire readystatechange at interactive before they tell the observer of the last elements, and what the records not yet told name is all in the document,
  // so one search of the document stands for reading them.
  function settle () {
    observer.takeRecords();
    reading = document.readyState === 'interactive';
    sweep();
    reading = false;
  }
  // The rows a file hands over: those of a marker the document does not hold are added. Each event of the rows, and the two events of the page's reading, get their listener
  // (adding one again does nothing, and puts back what document.open() erased), observing again does nothing new for a document already observed, and one search of the
  // document sets every row held.
  function hand (more) {
    var fresh = new Map();
    more.forEach(function (row) {
      if (byMarker.has(row[0])) return;
      if (!fresh.has(row[0])) fresh.set(row[0], []);
      fresh.get(row[0]).push(row);
    });
    fresh.forEach(function (list, marker) {
      byMarker.set(marker, list);
      list.forEach(function (row) {
        if (!row[2] && types.indexOf(row[1]) < 0) types.push(row[1]);
      });
    });
    types.forEach(function (type) { document.addEventListener(type, hear, { capture: true, passive: true }); });
    document.addEventListener('readystatechange', settle);
    document.addEventListener('DOMContentLoaded', settle);
    observer.observe(document, { childList: true, subtree: true });
    sweep();
  }
  document[key] = hand;
  hand(rows);
})([
${rowList(rows)}
]);
`
}
