// The early file: the one file a page loads for its `on...=` attributes, in the head, which holds the rows of every element of the page, the window's, <html>'s and <head>'s
// included. While the page is read, an observer of the document is told each element the parser made and sets its rows before the next script of the page runs, so the
// property a script reads is the handler and a listener it adds comes after it. Its listener on the document in the capture phase stays for the page's life, for what the
// observer never sees: a copy of an element a script puts in the page later, markup written after the page was read. What was set is kept by the document, under a key
// every early file of the page shares, so a library that merges the head of the next page (which loads that page's early file) sets a row once.
import { MARKER, nameInComment, rowList } from './page-handlers.ts'
import type { HandlerRow } from './page-handlers.ts'

/**
 * The text of the file for the `rows` of the elements of `page`, each marker's rows once however many elements carry it. A row is set on an element that carries its
 * marker and on no other, so markup of another page that enters this one gets a handler only where this page holds the very same row. A row of an element becomes its
 * event handler property, as its attribute made it, and is left alone when a script of the page set a function there first; a row of the window becomes the window's handler,
 * replacing one a script of the head set, and is replaced by one a script sets later, only when its element is the document's body, so an element that carries the body's marker
 * gets the body's rows of an element and never a handler of the window. A row is set once on an element: a handler that took itself off, or that a script
 * set to null, is never set again. The file leaves no name on the window.
 */
export function earlyFile (page: string, rows: readonly HandlerRow[]): string {
  return `// The on... attributes of ${nameInComment(page)}, set on the elements marked ${MARKER} as each is read, and on a copy a script puts in the page when its first event passes.
(function (rows) {
  // The rows of each marker, and the events the rows of an element are for.
  var byMarker = new Map();
  var types = [];
  rows.forEach(function (row) {
    if (!byMarker.has(row[0])) byMarker.set(row[0], []);
    byMarker.get(row[0]).push(row);
    if (!row[2] && types.indexOf(row[1]) < 0) types.push(row[1]);
  });
  // Runs a row's function as a browser runs an event handler: this is the element, and a result of false cancels the event.
  function call (row, target, event) {
    if (row[3].call(target, event) === false) event.preventDefault();
  }
  // A row of the window (<body onload>) becomes the window's handler when its element is read, as its attribute made it, and only when that element is the document's body
  // (the <frameset> of a frameset page): any other element that carries the body's marker is given the body's rows of an element and never a handler of the window. A row
  // of an element becomes its own event handler, unless a script of the page set a function already; it is a listener for an element whose property of that name is missing
  // or reads neither null nor a function (a form's control of that name).
  function set (row, target) {
    var name = 'on' + row[1];
    if (row[2]) {
      if (target === document.body) window[name] = row[3];
      return;
    }
    var current = name in target ? target[name] : undefined;
    if (typeof current === 'function') return;
    if (current === null) target[name] = row[3];
    else target.addEventListener(row[1], function (event) { call(row, this, event); });
  }
  // What was set, by element and row: kept by the document, so that every early file the page has loaded sets a row once, and a handler that took itself off, or that a
  // script set to null, is never set again. A WeakMap lets an element that leaves the page be collected; a copy of an element is another element.
  var key = Symbol.for('orivon.on');
  var done = document[key] || (document[key] = new WeakMap());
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
  // The rows of one element that carries a marker this file holds: for the events of one type, or every row when none is given.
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
  types.forEach(function (type) { document.addEventListener(type, hear, { capture: true, passive: true }); });
  // Every row of every marked element that is in the page.
  function sweep () {
    var marked = document.querySelectorAll('[${MARKER}]');
    for (var i = 0; i < marked.length; i++) rowsOf(marked[i]);
  }
  // The rows of an element a record names as added, and of the marked elements inside it: only what was added is looked at, so the cost of a page read in many steps is
  // that of its elements and not of its elements once for each step.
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
  sweep();
  // While the page is read, the browser tells the observer what the parser made, and what a script added, before the next script runs. A file loaded after the page was
  // read has set what the document holds and starts no observer.
  if (document.readyState === 'loading') {
    var observer = new MutationObserver(look);
    observer.observe(document, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', function () {
      sweep();
      observer.disconnect();
    });
  }
})([
${rowList(rows)}
]);
`
}
