// The windows a program put away, as a row of their titles along the bottom: buttons of the page, so the keyboard and a
// screen reader reach them.

import type { MinimizedWindow } from './protocol.js'

// Many windows wrap onto more lines, so that no button shrinks to a letter and none is off the edge.
const ROW = { position: 'absolute', left: '0', bottom: '0', display: 'flex', flexWrap: 'wrap', gap: '4px', padding: '4px', maxWidth: '100%', maxHeight: '50%', boxSizing: 'border-box', overflow: 'auto', zIndex: '1' }
const BUTTON = { font: '13px/1.4 sans-serif', padding: '4px 12px', maxWidth: '16em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', background: '#2b2b2bf0', color: '#eee', border: '1px solid #555', borderRadius: '4px', cursor: 'pointer' }

export function minimizedRow (container: HTMLElement, restore: (window: number) => void): { show (windows: readonly MinimizedWindow[]): void } {
  let row: HTMLElement | undefined
  return {
    show (windows) {
      if (windows.length === 0) { row?.remove(); row = undefined; return }
      const doc = container.ownerDocument
      if (row === undefined) {
        row = doc.createElement('div')
        row.setAttribute('role', 'toolbar')
        row.setAttribute('aria-label', 'Windows put away or waiting')
        Object.assign(row.style, ROW)
        container.append(row)
      }
      row.replaceChildren(...windows.map(({ id, title }) => {
        const button = doc.createElement('button')
        button.type = 'button'
        button.textContent = title
        button.title = title
        Object.assign(button.style, BUTTON)
        button.addEventListener('click', () => { restore(id) })
        return button
      }))
    }
  }
}
