// The clipboard, within what a browser allows: out, what a program copied is written at once or at the person's next press;
// in, the paste event of Ctrl+V gives what is there without a question to the person.

import type { ClipboardItemBytes } from './protocol.js'

export const MOST_CLIPBOARD = 64 * 1024 * 1024
/** The kinds a browser lets a page write. */
const OUT = ['text/plain', 'text/html', 'image/png'] as const
const TEXT_SOURCES = ['text/plain;charset=utf-8', 'text/plain', 'UTF8_STRING', 'TEXT', 'STRING']

export interface ClipboardOptions {
  read: (mime: string) => Promise<Uint8Array | undefined>
  outside: (items: ClipboardItemBytes[]) => void
  warn: (message: string) => void
}

/** The program's type that gives the browser's `wanted`, of what it offers. */
export function sourceOf (wanted: typeof OUT[number], offered: readonly string[]): string | undefined {
  return (wanted === 'text/plain' ? TEXT_SOURCES : [wanted]).find((type) => offered.includes(type))
}

/** The pixels of a picture as the browser decodes it, without its colour profile. */
async function pixelsOf (picture: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(picture, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const paint = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D
  paint.drawImage(bitmap, 0, 0)
  const data = paint.getImageData(0, 0, bitmap.width, bitmap.height)
  bitmap.close()
  return data
}

/** A browser encodes a picture anew when a page writes it, so its bytes say nothing: its pixels do. */
async function samePicture (a: Blob, b: Blob): Promise<boolean> {
  try {
    const [x, y] = await Promise.all([pixelsOf(a), pixelsOf(b)])
    if (x.width !== y.width || x.height !== y.height) return false
    const p = new Uint32Array(x.data.buffer), q = new Uint32Array(y.data.buffer)
    return p.every((value, at) => value === q[at])
  } catch {
    return false
  }
}

export function clipboardOf (options: ClipboardOptions): {
  offered (types: readonly string[]): void
  /** A press of the person: what could not be written yet is written now. */
  gesture (): void
  /** The person goes elsewhere, and may copy there: what waits to be written is no longer the newest. */
  away (): void
  /** A program ended, and with it perhaps what it copied: from here on the browser's clipboard is all there is. */
  ended (): void
  paste (event: ClipboardEvent): Promise<void>
} {
  let pending: (() => Promise<void>) | undefined
  let warned = false
  /** The text a program's copy put on the browser's clipboard, '' where it had none: found there at a paste, the copy is still the newest. */
  let own: string | undefined
  /** The picture of a copy that had no text: all that tells it from a newer one. */
  let picture: Blob | undefined
  /** The newest copy of a program is not on the browser's clipboard yet, and the person has not left since: what a paste finds there is older. */
  let unwritten = false
  let newest = 0

  const write = async (types: readonly string[], copy: number): Promise<void> => {
    const parts: Record<string, Promise<Blob>> = {}
    let text = ''
    for (const wanted of OUT) {
      const source = sourceOf(wanted, types)
      if (source === undefined) continue
      parts[wanted] = options.read(source).then((bytes) => {
        if (bytes === undefined || bytes.length > MOST_CLIPBOARD) throw new Error(`no ${wanted} to copy`)
        // A slower copy never lands over a newer one.
        if (copy !== newest) throw new Error('a newer copy was made')
        if (wanted === 'text/plain') text = new TextDecoder().decode(bytes)
        return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: wanted })
      })
      parts[wanted].catch(() => {})
    }
    // A copy of kinds no page may write replaces what was there all the same.
    if (Object.keys(parts).length === 0) parts['text/plain'] = Promise.resolve(new Blob([''], { type: 'text/plain' }))
    await navigator.clipboard.write([new ClipboardItem(parts)])
    if (copy !== newest) return
    unwritten = false
    own = text
    picture = text === '' ? await parts['image/png'] : undefined
  }

  return {
    offered (types) {
      const copy = ++newest
      unwritten = true
      const attempt = async (): Promise<void> => { await write(types, copy) }
      pending = undefined
      void attempt().catch(() => { if (copy === newest) pending = attempt })
    },
    gesture () {
      const attempt = pending
      pending = undefined
      attempt?.().catch((error: unknown) => {
        if (warned) return
        warned = true
        options.warn(`what the program copied could not be put on the clipboard: ${error instanceof Error ? error.message : String(error)}`)
      })
    },
    away () { pending = undefined; unwritten = false },
    ended () { own = undefined; unwritten = false },
    async paste (event) {
      const data = event.clipboardData
      if (data === null) return
      event.preventDefault()
      // The browser's clipboard still holds what was there before the program's copy, which would replace it.
      if (unwritten) return
      // The event's data is only there while it is handled: all of it is asked for before the first wait.
      const strings = ['text/plain', 'text/html'].map((type) => ({ type, text: data.getData(type) })).filter((one) => one.text !== '')
      const files = [...data.files].filter((file) => file.type !== '' && file.size <= MOST_CLIPBOARD)
      const text = data.getData('text/plain').replaceAll('\r\n', '\n')
      if (own !== undefined && text === own.replaceAll('\r\n', '\n')) {
        if (text !== '' || files.length === 0) return
        const pasted = files.find((file) => file.type === 'image/png')
        if (picture !== undefined && pasted !== undefined && await samePicture(picture, pasted)) return
      }
      own = undefined
      const encoder = new TextEncoder()
      const items: ClipboardItemBytes[] = strings.map(({ type, text }) => ({ type, bytes: encoder.encode(text) }))
      for (const file of files) items.push({ type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) })
      options.outside(items)
    }
  }
}
