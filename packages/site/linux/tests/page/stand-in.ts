// A display Worker that draws nothing: it says on a channel everything the page asks of it, and does what it is told there.

import { steady } from '../../src/steady.js'
import { serveDisplay, type WorkerScope } from '../../src/page/worker.js'

const channel = new BroadcastChannel('stand-in')
const seen = (call: string, ...args: unknown[]): void => { channel.postMessage({ call, args }) }

serveDisplay(self as unknown as WorkerScope, (canvas, page, size) => {
  seen('create', size, canvas.constructor.name)
  channel.onmessage = ({ data }) => {
    if (data.tell === 'title') page.title(data.value)
    else if (data.tell === 'cursor') page.cursor(data.value)
    else if (data.tell === 'fullscreen') page.fullscreen(data.value)
    else if (data.tell === 'pointer-lock') page.pointerLock(data.value)
    else if (data.tell === 'text-input') page.textInput(data.value)
    else if (data.tell === 'copy') page.clipboard.offered(['text/plain;charset=utf-8', 'text/html'], async (type) => new TextEncoder().encode(type === 'text/html' ? '<b>copied</b>' : data.value))
    else if (data.tell === 'copy-shape') page.clipboard.offered(['image/x-inkscape-svg'], async () => new TextEncoder().encode('<svg/>'))
    else if (data.tell === 'copy-picture') page.clipboard.offered(['image/png', 'image/x-layers'], async () => data.value)
    else if (data.tell === 'error') page.error(data.value)
    else if (data.tell === 'minimized') page.minimized(data.value)
    else if (data.tell === 'paste') void page.clipboard.outside?.read('UTF8_STRING').then((bytes) => { seen('pasted', new TextDecoder().decode(bytes), page.clipboard.outside?.types) })
  }
  return {
    connect: (path, port, program) => { seen('clock', steady(0)); seen('connect', path, program); port.close() },
    ended: (program) => { seen('ended', program) },
    input: (event) => { seen('input', event) },
    restore: (window) => { seen('restore', window) },
    clipboardChanged: () => { seen('outside', page.clipboard.outside?.types) },
    resize: (width, height, scale) => { seen('resize', { width, height, scale }) },
    visible: (on) => { seen('visible', on) },
    fullscreen: (on) => { seen('fullscreen', on) },
    drop: (x, y, uris, text) => { seen('drop', x, y, uris, ...(text === undefined ? [] : [text])) },
    close: () => { seen('close') }
  }
})
