// A question over the page. The browser opens a picker or a tab only just after a click or a key press, and a program
// may ask at any time: then the person's click on this is the one that counts.

export interface Ask {
  /** Resolves with what `run` answers, called in the click itself, or `undefined` when the person says no. */
  <T>(question: string, yes: string, run: () => Promise<T>, signal: AbortSignal): Promise<T | undefined>
}

const BAR = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483647;display:flex;gap:8px;align-items:center;' +
  'max-width:90vw;padding:8px 12px;border-radius:8px;border:1px solid CanvasText;background:Canvas;color:CanvasText;font:14px sans-serif'

export function prompts (document: Document): Ask {
  // One question at a time.
  let last: Promise<unknown> = Promise.resolve()
  const one = <T>(question: string, yes: string, run: () => Promise<T>, signal: AbortSignal): Promise<T | undefined> => new Promise((resolve, reject) => {
    if (signal.aborted) { resolve(undefined); return }
    const bar = document.createElement('div')
    bar.setAttribute('role', 'dialog')
    bar.tabIndex = -1
    const before = document.activeElement as HTMLElement | null
    bar.style.cssText = BAR
    const text = document.createElement('span')
    text.textContent = question
    const accept = document.createElement('button')
    accept.type = 'button'
    accept.textContent = yes
    const cancel = document.createElement('button')
    cancel.type = 'button'
    cancel.textContent = 'Cancel'
    bar.append(text, accept, cancel)
    const gone = (): void => { bar.remove(); before?.focus({ preventScroll: true }); signal.removeEventListener('abort', no) }
    const no = (): void => { gone(); resolve(undefined) }
    signal.addEventListener('abort', no, { once: true })
    cancel.addEventListener('click', no)
    accept.addEventListener('click', () => { gone(); run().then(resolve, reject) })
    document.body.append(bar)
    // Not the button: the key the person is typing meanwhile would answer yes.
    bar.focus()
  })
  return async <T>(question: string, yes: string, run: () => Promise<T>, signal: AbortSignal): Promise<T | undefined> => {
    const next = last.then(async () => await one(question, yes, run, signal))
    last = next.catch(() => {})
    return await next
  }
}
