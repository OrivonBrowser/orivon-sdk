// The browser's own question before a tab with a running program is reloaded or closed.

/** A browser asks only where the person has pressed into the page, so an untouched one is left at once. */
export function askBeforeLeaving (window: Window, running: () => boolean, signal: AbortSignal): void {
  window.addEventListener('beforeunload', (event) => {
    // `orivon-sdk start` reloads its pages after a change, by a script it adds to them: a question there stops the reload.
    if (running() && window.document.querySelector('script[src*="orivon-start/"]') === null) event.preventDefault()
  }, { signal })
}
