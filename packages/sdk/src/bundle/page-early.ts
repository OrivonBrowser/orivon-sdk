// The early file: the file a page loads ahead of the first element that fires a load, an error or a media event by itself, and which holds the rows for those
// events (`isEarly`). An element's first event of its type is dispatched before the handlers file at the end of the body runs, and nothing above the element
// hears a load or an error, so this file listens on the document in the capture phase, where every element's event passes before the element's own listeners.
// When the event is one of a row of the element that carries the marker, the row is set on the element then, by the rule of the handlers file (`SET`), and the
// browser runs it for that very event. A row whose event does not come before the page is read is set when it has been.
import { CALL, MARKER, SET, rowList } from './page-handlers.ts'
import type { HandlerRow } from './page-handlers.ts'

/**
 * The text of the file for the early `rows` of `page`. Each row is set on its element once, as the first event of its type passes or, failing that, when the
 * page has been read (`DOMContentLoaded`); the file keeps a list of what it set or left alone, so a handler that took itself off (`this.onload = null`) is
 * never set again. When the page has been read it takes its listeners off the document, and it leaves no name on the window.
 */
export function earlyFile (page: string, rows: readonly HandlerRow[]): string {
  const types = [...new Set(rows.map((row) => row.event))]
  return `// The on... attributes of ${page} for the events an element fires while the page is read, set on the elements marked ${MARKER} as the first event of each passes.
(function () {
  var rows = [
${rowList(rows)}
  ];
  var types = ${JSON.stringify(types)};
${CALL}${SET}  // What was set or left alone, by element and row: a handler that took itself off is not set again.
  var done = [];
  function once (row, target) {
    for (var i = 0; i < done.length; i++) {
      if (done[i][0] === target && done[i][1] === row) return;
    }
    done.push([target, row]);
    set(row, target);
  }
  // A load or an error does not bubble, so only a listener on the document in the capture phase hears an element's before the element's own listeners do: a
  // function set now is run for this event.
  function hear (event) {
    var target = event.target;
    var id = target && typeof target.getAttribute === 'function' ? target.getAttribute('${MARKER}') : null;
    if (id === null) return;
    rows.forEach(function (row) {
      if (String(row[0]) === id && row[1] === event.type) once(row, target);
    });
  }
  types.forEach(function (type) { document.addEventListener(type, hear, true); });
  // The rows whose event did not come before the page was read.
  function read () {
    document.removeEventListener('DOMContentLoaded', read);
    types.forEach(function (type) { document.removeEventListener(type, hear, true); });
    rows.forEach(function (row) {
      var targets = document.querySelectorAll('[${MARKER}="' + row[0] + '"]');
      for (var i = 0; i < targets.length; i++) once(row, targets[i]);
    });
  }
  document.addEventListener('DOMContentLoaded', read);
})();
`
}
