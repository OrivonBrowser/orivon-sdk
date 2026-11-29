// The early file: the file a page loads ahead of the first element that holds an `on...=` attribute, and which holds the rows of every element (`isEarly`). An
// event that an element fires, or that a script fires at it, while the page is still being read comes before the handlers file at the end of the body runs, and a
// copy of an element that a script puts in the page has no handler of its own, so this file listens on the document in the capture phase, where every event passes
// before its target's own listeners, for as long as the page lives. When an event passes, the rows of each element of its path that carries the marker are set on
// that element, by the rule of the handlers file (`SET`), and the browser runs them for that very event. The path is the event's own, so it holds the elements of an
// open shadow tree for an event that leaves the tree, and none for one that stays in it or for an element of a closed tree. The handlers file tells it, with one event on
// the document, when the body has been read, and it then sets every row of every marked element that is in the page; DOMContentLoaded does the same for what is left.
import { CALL, MARKER, READ_EVENT, SET, nameInComment, rowList } from './page-handlers.ts'
import type { HandlerRow } from './page-handlers.ts'

/**
 * The text of the file for the early `rows` of `page`. Each row is set on its element once, as the first event of its type passes the element or one inside it or,
 * failing that, when the body has been read; the file keeps what it set or left alone by element in a `WeakMap`, so that an element that leaves the page is
 * collected, a copy of an element is set at its first event, and a handler that took itself off (`this.onclick = null`) is never set again. It never takes its
 * listeners off the document, and it leaves no name on the window.
 */
export function earlyFile (page: string, rows: readonly HandlerRow[]): string {
  const types = [...new Set(rows.map((row) => row.event))]
  return `// The on... attributes of ${nameInComment(page)}, set on the elements marked ${MARKER} as the first event of each passes, for as long as the page lives, and on every one of them when the body has been read.
(function (rows) {
  var types = ${JSON.stringify(types)};
  // The rows of each element, by the number of its marker.
  var byId = new Map();
  rows.forEach(function (row) {
    var key = String(row[0]);
    if (!byId.has(key)) byId.set(key, []);
    byId.get(key).push(row);
  });
${CALL}${SET}  // What was set or left alone, by element and row. A WeakMap lets an element that leaves the page be collected; a copy of an element is another element, so its
  // rows are set at its first event; a handler that took itself off (this.onclick = null) is never set again.
  var done = new WeakMap();
  function once (row, target) {
    var kept = done.get(target);
    if (kept === undefined) {
      kept = [];
      done.set(target, kept);
    }
    if (kept.indexOf(row) >= 0) return;
    kept.push(row);
    set(row, target);
  }
  // The rows of one element that carries the marker: for the events of one type, or for every type when none is given.
  function rowsOf (target, type) {
    var id = typeof target.getAttribute === 'function' ? target.getAttribute('${MARKER}') : null;
    var list = id === null ? undefined : byId.get(id);
    if (list === undefined) return;
    list.forEach(function (row) {
      if (type === undefined || row[1] === type) once(row, target);
    });
  }
  // The nodes an event goes through, its target first: the path the event reports, which holds the elements of an open shadow tree (the document reads their host as
  // the target), or, for an event that reports none, the target and the nodes that hold it. A closed tree shows the document its host only.
  function pathOf (event) {
    if (typeof event.composedPath === 'function') return event.composedPath();
    var path = [];
    for (var node = event.target; node; node = node.parentNode) path.push(node);
    return path;
  }
  // An event passes the document in the capture phase before the listeners of its target, whether or not it bubbles, so the rows of its target and of each element that
  // holds it are set in time for the browser to run them for this very event. The listener is passive, so it never holds up a scroll or a touch. An event that does not
  // leave a shadow tree never passes the document.
  function hear (event) {
    var path = pathOf(event);
    for (var i = 0; i < path.length; i++) rowsOf(path[i], event.type);
  }
  types.forEach(function (type) { document.addEventListener(type, hear, { capture: true, passive: true }); });
  // Every row of every marked element that is in the page.
  function read () {
    var all = document.querySelectorAll('[${MARKER}]');
    for (var i = 0; i < all.length; i++) rowsOf(all[i]);
  }
  document.addEventListener('${READ_EVENT}', read);
  document.addEventListener('DOMContentLoaded', read);
})([
${rowList(rows)}
]);
`
}
