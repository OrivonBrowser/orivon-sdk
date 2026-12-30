// What the person is told when a program ends or the display fails: a few lines over the canvas.

const BAR = { position: 'absolute', left: '0', right: '0', bottom: '0', maxHeight: '60%', overflow: 'auto', margin: '0', padding: '8px 12px', font: '13px/1.4 monospace', whiteSpace: 'pre-wrap', background: '#1d1d1df0', color: '#eee', zIndex: '1' }
const CLOSE = { float: 'right', marginLeft: '8px', font: 'inherit', background: 'transparent', color: 'inherit', border: '1px solid #555', borderRadius: '4px', cursor: 'pointer' }

export interface Status {
  say (text: string): void
  link (text: string, href: string): void
}

const LOADING = { position: 'absolute', left: '0', right: '0', top: '45%', textAlign: 'center', font: '13px/1.4 monospace', color: '#999', pointerEvents: 'none' }

/** Says `Loading <name>` in the middle of `container` if the returned call has not been made within `after` ms. */
export function loading (container: HTMLElement, name: string, after = 800): () => void {
  const line = container.ownerDocument.createElement('div')
  Object.assign(line.style, LOADING)
  line.setAttribute('role', 'progressbar')
  line.setAttribute('aria-label', `Loading ${name}`)
  line.textContent = `Loading ${name} ...`
  const timer = setTimeout(() => { container.append(line) }, after)
  return () => { clearTimeout(timer); line.remove() }
}

/** How an exit reads: by its signal, or by its code. */
export const ended = (name: string, code: number | null, signal: string | null): string =>
  signal === null ? `${name} ended with exit code ${code ?? 'unknown'}` : `${name} was ended by ${signal}`

/** `closed` is told when the person puts the lines away, so that the keyboard goes back to the programs. */
export function statusOf (container: HTMLElement, closed: () => void): Status {
  const doc = container.ownerDocument
  let lines: HTMLElement | undefined
  const make = (): HTMLElement => {
    const box = doc.createElement('div')
    Object.assign(box.style, BAR)
    const close = doc.createElement('button')
    close.type = 'button'
    close.textContent = 'x'
    close.setAttribute('aria-label', 'Close these lines')
    Object.assign(close.style, CLOSE)
    close.addEventListener('click', () => { box.remove(); lines = undefined; closed() })
    const list = doc.createElement('div')
    list.setAttribute('role', 'status')
    box.append(close, list)
    container.append(box)
    return list
  }
  const line = (): HTMLElement => {
    lines ??= make()
    const made = doc.createElement('div')
    lines.append(made)
    while (lines.childElementCount > 20) lines.firstElementChild?.remove()
    return made
  }
  return {
    say (text) { line().textContent = text },
    link (text, href) {
      const row = line()
      const link = doc.createElement('a')
      Object.assign(link, { href, target: '_blank', rel: 'noopener', textContent: href })
      link.style.color = '#8cf'
      row.append(`${text}: `, link)
    }
  }
}
