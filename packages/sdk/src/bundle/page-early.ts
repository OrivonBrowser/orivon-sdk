// The early file: the one file a page loads for its `on...=` attributes, in the head, which holds the rows of every element of the page, the window's, <html>'s and <head>'s
// included. The first early file a document loads makes one observer of the document for the document's life, and every later one (a library that merges the next page's head
// loads that page's) hands its rows to it. The observer is told each element the parser made, each a script adds, and each change a script makes to an element's marker, before
// the next script of the page runs, and sets its rows, so the property a script reads is the handler and a listener it adds comes after it; the tag stands ahead of the page's
// own scripts, so its observer is the first. Its listeners at `readystatechange` and `DOMContentLoaded` are on the window in the capture phase, which a browser runs ahead of
// every listener of the document in either phase, and so ahead of every listener of the page. Its listener on the document in the capture phase stays too, for what the
// observer never sees: an element of a shadow tree. A library that morphs the whole page appends the next page's head scripts, that page's file among them, and morphs the body
// before the file has loaded: the file remembers that body, and sets the window's rows of its new marker when the file that holds them is handed over.
import { MARKER, nameInComment, rowList } from './page-handlers.ts'
import type { HandlerRow } from './page-handlers.ts'

/**
 * The SDK's text of the file between its first line and its rows, in parts: the comment above a part is for whoever maintains the SDK, and says what the part is for. None of them is
 * written into the file. A site publishes one such file for each of its pages that holds an `on...=` attribute and keeps them pinned, so a comment in the file is paid for by every
 * site for as long as it lives. The parts are joined by line feeds, so the file's lines are those of the parts as written here, with their indentation. The comments are left out of
 * this text and never taken out of a finished file: a row's code is the site's own, and a `//` in it may be inside a string.
 */
const FIXED_TEXT = [
  // The document's state is made by the first early file it loads and kept for its life. A later file (a library that merges the next page's head loads the next page's)
  // hands its rows to the function the first put on the document under this key, and does nothing else. A later version of this file whose function takes anything else
  // must use another key.
  `  var key = Symbol.for('orivon.on');
  if (typeof document[key] === 'function') {
    document[key](rows);
    return;
  }`,
  // The rows of each marker, and the events the rows of an element are for.
  `  var byMarker = new Map();
  var types = [];`,
  // Runs a row's function as a browser runs an event handler: this is the element, and a result of false cancels the event.
  `  function call (row, target, event) {
    if (row[3].call(target, event) === false) event.preventDefault();
  }`,
  // A row of the window (<body onload>) becomes the window's handler when its element is read, as its attribute made it, and only when that element is the document's body
  // (the <frameset> of a frameset page) and the document's parser made it: any other element that carries the body's marker, and a body that enters the page after it was
  // read (the next page's, swapped in by a library that visits pages), is given the body's rows of an element and never a handler of the window, as its attribute gives none
  // in Chromium and WebKit (Firefox sets the attribute's). The parser's body is the one read while the document is loading, which a document.write after the load makes
  // true again, and the one the search made when the page has just been read finds (reading), for a page whose last elements the observer is told of after readystatechange.
  // A body that enters between interactive and DOMContentLoaded is left alone when the observer was told of it, and set at the search made at DOMContentLoaded when it was
  // not told yet. A row of an element becomes its own event handler, unless a script of the page set a function already; it is a listener for an element whose property of
  // that name is missing or reads neither null nor a function (a form's control of that name). forced is for a change of an element's marker: the row is the handler
  // whatever holds the property, and the window's row is set at any time, since the element is in the page.
  `  var reading = false;
  function set (row, target, forced) {
    var name = 'on' + row[1];
    if (row[2]) {
      if (target === document.body && (forced || reading || document.readyState === 'loading')) window[name] = row[3];
      return;
    }
    var current = name in target ? target[name] : undefined;
    if (typeof current === 'function' && !forced) return;
    if (current === null || typeof current === 'function') {
      target[name] = row[3];
      return;
    }
    var kept = done.get(target);
    var id = row[0] + ' ' + row[1];
    var listener = typeof kept.get(id) === 'function' ? kept.get(id) : function (event) { call(row, this, event); };
    kept.set(id, listener);
    target.addEventListener(row[1], listener);
  }`,
  // What was set, by element and row, so that a row is set once on an element, and a handler that took itself off, or that a script set to null, is never set again: the
  // listener this file added for the row, or null when the row became the element's property or the window's. A WeakMap lets an element that leaves the page be collected;
  // a copy of an element is another element.
  `  var done = new WeakMap();
  function keep (target) {
    var kept = done.get(target);
    if (kept === undefined) {
      kept = new Map();
      done.set(target, kept);
    }
    return kept;
  }
  function once (row, target) {
    var kept = keep(target);
    var id = row[0] + ' ' + row[1];
    if (kept.has(id)) return;
    kept.set(id, null);
    set(row, target, false);
  }`,
  // The rows of one element that carries a marker the document holds: for the events of one type, or every row when none is given.
  `  function rowsOf (target, type) {
    var marker = typeof target.getAttribute === 'function' ? target.getAttribute('${MARKER}') : null;
    var list = marker === null ? undefined : byMarker.get(marker);
    if (list === undefined) return;
    list.forEach(function (row) {
      if (type === undefined || (row[1] === type && !row[2])) once(row, target);
    });
  }`,
  // An event passes the document in the capture phase before the listeners of its target, whether or not it bubbles, so the rows of its target and of each element that
  // holds it are set in time for the browser to run them for this very event. The records not yet told come first, so a change a script made just before it fired the event
  // is applied before the rows are looked at. The path is the event's own: it holds the elements of an open shadow tree for an event that leaves the tree, and none for
  // one that stays in it or for an element of a closed tree. The listener is passive, so it never holds up a scroll or a touch.
  `  function hear (event) {
    look(observer.takeRecords());
    var path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (path.length > 0) {
      for (var i = 0; i < path.length; i++) rowsOf(path[i], event.type);
    } else {
      for (var node = event.target; node; node = node.parentNode) rowsOf(node, event.type);
    }
  }`,
  // Every row of every marked element that is in the page.
  `  function sweep () {
    var marked = document.querySelectorAll('[${MARKER}]');
    for (var i = 0; i < marked.length; i++) rowsOf(marked[i]);
  }`,
  // The rows of an element a record names as added, and of the marked elements inside it: only what was added is looked at, so the cost of a page read or changed in many
  // steps is that of its elements and not of its elements once for each step.
  `  function take (node) {
    rowsOf(node);
    if (node.firstElementChild === null) return;
    var marked = node.querySelectorAll('[${MARKER}]');
    for (var i = 0; i < marked.length; i++) rowsOf(marked[i]);
  }`,
  // The rows of a marker by event, the window's apart from an element's, for the table of a change.
  `  function byEvent (marker) {
    var list = marker === null ? undefined : byMarker.get(marker);
    var map = new Map();
    if (list !== undefined) list.forEach(function (row) { map.set((row[2] ? 'window ' : 'element ') + row[1], row); });
    return map;
  }`,
  // A row as the element's own, whatever holds the property, and whatever listener this file added for it kept: the row is the handler.
  `  function put (row, target) {
    var kept = keep(target);
    var id = row[0] + ' ' + row[1];
    if (!kept.has(id)) kept.set(id, null);
    set(row, target, true);
  }`,
  // A row's listener, when this file added one, taken off the element and forgotten. Whether there was one is the result.
  `  function release (row, target) {
    var kept = done.get(target);
    var id = row[0] + ' ' + row[1];
    var listener = kept === undefined ? undefined : kept.get(id);
    if (kept !== undefined) kept.delete(id);
    if (typeof listener !== 'function') return false;
    target.removeEventListener(row[1], listener);
    return true;
  }`,
  // A row taken off, as removing its attribute takes the handler off: the window's property for a row of the window on the body, else the listener this file added for it, else
  // the element's property set to null, whatever holds it, a function a script of the page set there included.
  `  function off (row, target) {
    if (release(row, target)) return;
    var name = 'on' + row[1];
    if (row[2]) {
      if (target === document.body) window[name] = null;
    } else if (name in target) {
      target[name] = null;
    }
  }`,
  // The body whose marker a script changed to one the document holds no rows for, with that marker: the latest such change, since any later change of the body's marker
  // replaces it or clears it. The file that holds the marker's rows may be loaded later (a library that morphs a page appends the next page's head scripts and morphs the body
  // at once), and hand sets the window's rows then.
  `  var lone = null;`,
  // A script changed the marker of target from before to after, either null or one the document holds no rows for (which names no event). For each event: one only
  // the old marker names is taken off; one only the new names, or both name with other code (the two functions read as different text), has the later code as its handler; one both
  // name with the same code is left as it is, and what was recorded of it is carried to the new marker, so a handler that took itself off or that a script replaced stays so.
  `  function change (target, before, after) {
    if (before === after) return;
    if (target === document.body) lone = after !== null && !byMarker.has(after) ? { body: target, marker: after } : null;
    var was = byEvent(before);
    var now = byEvent(after);
    was.forEach(function (row, key) {
      var next = now.get(key);
      if (next === undefined) {
        off(row, target);
      } else if (String(next[3]) !== String(row[3])) {
        release(row, target);
        put(next, target);
      } else {
        var kept = done.get(target);
        var id = row[0] + ' ' + row[1];
        if (kept !== undefined && kept.has(id)) {
          kept.set(next[0] + ' ' + next[1], kept.get(id));
          kept.delete(id);
        }
      }
    });
    now.forEach(function (row, key) {
      if (!was.has(key)) put(row, target);
    });
  }`,
  // The changes of a marker a batch of records names, in order: a record's change is from the value it holds (the attribute before it) to the value the next record of the same
  // element holds, or the attribute now for the last one, so changes made one after another in one script (A, B, then A again) are each applied.
  `  function follow (records) {
    var later = new Map();
    var steps = [];
    for (var i = records.length - 1; i >= 0; i--) {
      if (records[i].type !== 'attributes') continue;
      var target = records[i].target;
      steps[i] = [target, records[i].oldValue, later.has(target) ? later.get(target) : target.getAttribute('${MARKER}')];
      later.set(target, records[i].oldValue);
    }
    steps.forEach(function (step) { change(step[0], step[1], step[2]); });
  }`,
  // The elements a batch of records names as added, each once, and none that another element of the batch holds, since that one's search reaches it, and then the changes
  // of a marker, which find an element added and changed in one script with the rows of the marker it has now.
  `  function look (records) {
    var added = new Set();
    var changed = false;
    records.forEach(function (record) {
      if (record.type === 'attributes') changed = true;
      for (var i = 0; i < record.addedNodes.length; i++) {
        if (record.addedNodes[i].nodeType === 1) added.add(record.addedNodes[i]);
      }
    });
    added.forEach(function (node) {
      if (!added.has(node.parentNode)) take(node);
    });
    if (changed) follow(records);
  }`,
  // The one observer of the document, for its life: the browser tells it what the parser made, what a script added and each change of a marker, before the next script runs and
  // ahead of any observer the page makes after this file.
  `  var observer = new MutationObserver(look);`,
  // Firefox and WebKit fire readystatechange at interactive before they tell the observer of the last elements, and what the records not yet told name as added is all in the
  // document, so one search of the document stands for reading them. The changes of a marker they hold are not in the document's state yet and are made first.
  `  function settle () {
    reading = document.readyState === 'interactive';
    follow(observer.takeRecords());
    sweep();
    reading = false;
  }`,
  // The remembered body, when a file has handed over the rows of its marker and it is still the document's body and carries the marker: each row of the window of that marker
  // becomes the window's handler where the property is empty, as its attribute would have made it when the script gave it, and is recorded as any row is; a function a script
  // set since is later than the attribute and stays. The body is forgotten then, and also when it is no longer the document's body (one that enters the page gets no row of the window).
  `  function adopt () {
    if (lone === null) return;
    var body = document.body;
    if (body !== lone.body) {
      lone = null;
      return;
    }
    var list = byMarker.get(lone.marker);
    if (list === undefined || body.getAttribute('${MARKER}') !== lone.marker) return;
    lone = null;
    list.forEach(function (row) {
      if (!row[2]) return;
      var name = 'on' + row[1];
      keep(body).set(row[0] + ' ' + row[1], null);
      if (window[name] === null || window[name] === undefined) window[name] = row[3];
    });
  }`,
  // The rows a file hands over: those of a marker the document does not hold are added. Each event of the rows gets its listener on the document, and the two events of the page's
  // reading theirs on the window in the capture phase, where they run ahead of every listener of the document in either phase (both events are fired at the document, whose
  // path holds the window): adding one again does nothing, and puts back what document.open() erased, observing again does nothing new for a document already observed, and
  // one search of the document sets every row held, after the window's rows of a body a script gave this file's marker.
  `  function hand (more) {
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
    window.addEventListener('readystatechange', settle, true);
    window.addEventListener('DOMContentLoaded', settle, true);
    observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['${MARKER}'], attributeOldValue: true });
    adopt();
    sweep();
  }
  document[key] = hand;
  hand(rows);`
].join('\n')

/**
 * The text of the file for the `rows` of the elements of `page`, each marker's rows once however many elements carry it. A row is set on an element that carries its
 * marker and on no other, so markup of another page that enters this one gets a handler only where this page holds the very same row. A row of an element becomes its
 * event handler property, as its attribute made it, and is left alone when a script of the page set a function there first; a row of the window becomes the window's handler,
 * replacing one a script of the head set, and is replaced by one a script sets later, only when its element is the document's body and the document's parser made it, so an
 * element that carries the body's marker, and a body that enters the page after it was read, get the body's rows of an element and never a handler of the window. A row is set once on an element: a handler that took itself off, or that a script
 * set to null, is never set again. A copy a script puts in the page is set when that script ends, so what the script itself reads of the copy is as the browser made it.
 * When a script changes the marker of an element that is in the page (a library that morphs a page gives the element the next page's attributes), each event is as the attributes
 * as written would leave it: the handler of an event only the old marker names is taken off, whatever holds it, a function a script set included; the code of the new marker is
 * the handler when only it names the event or when it names it with other code, whatever held the property; and an event both name with the same code is left as it is, a
 * handler that took itself off or that a script replaced included. A marker the document holds no rows for names none. On `document.body` the rows of the window follow the same
 * rule on the window; the rules of an element that is added are as above. A body whose marker a script changed to one the document holds no rows for is remembered (the
 * latest such change; a later change of its marker replaces or clears it), and when a file that holds the marker's rows is handed over while that body is still the document's
 * and carries the marker, each row of the window of that marker becomes the window's handler where the property is empty, so a function a script set since the change stays;
 * a body that enters the page, and a marker no file ever brings, give none. The file leaves no name on the window, and puts one function on the document, under
 * `Symbol.for('orivon.on')`, by which a later file hands over its rows.
 */
export function earlyFile (page: string, rows: readonly HandlerRow[]): string {
  return `// The on... attributes of ${nameInComment(page)}, set on each element marked ${MARKER} as it is read or put in the page.
(function (rows) {
${FIXED_TEXT}
})([
${rowList(rows)}
]);
`
}
