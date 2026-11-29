// The recorder: the file a page loads ahead of the first element that fires a load or an error by itself. It listens on the document in the capture phase,
// where every element's event passes, since these events do not bubble, and keeps the ones whose target carries the marker of a moved handler, in the order
// they fired, for the handlers file (`listenerFile`), which takes them and stops it. A constant text: the same bytes for every page.
import { EARLY_EVENTS, MARKER, RECORDER_NAME } from './page-handlers.ts'

export function recorderFile (): string {
  return `// Keeps what the elements marked ${MARKER} fire before the page's handlers file runs, which a load or an error lets nothing above the element hear; that file takes it and stops this.
(function () {
  if (window.${RECORDER_NAME}) return;
  var types = ${JSON.stringify(EARLY_EVENTS)};
  var heard = [];
  function hear (event) {
    var target = event.target;
    if (target && typeof target.hasAttribute === 'function' && target.hasAttribute(${JSON.stringify(MARKER)})) heard.push(event);
  }
  types.forEach(function (type) { document.addEventListener(type, hear, true); });
  window.${RECORDER_NAME} = {
    events: heard,
    stop: function () { types.forEach(function (type) { document.removeEventListener(type, hear, true); }); }
  };
})();
`
}
