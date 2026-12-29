// What lies outside the page is written into a program's pipe as the pipe takes it: in pieces, and never more than the
// pipe holds for a reader ahead of it. One message of the whole content is refused by the host above 16 MiB.

const PIECE = 64 * 1024
/** Posted and not yet said to be taken: the reader answers with the number of bytes, or false once nobody reads. */
const WINDOW = 1024 * 1024
/** How long a reader that takes nothing is waited for. */
const IDLE = 60_000

/** Writes `bytes` to the pipe behind `to` and ends it. `gaveUp` is told when the reader stopped taking. */
export function writeAll (to: MessagePort, bytes: Uint8Array, gaveUp: (why: string) => void): void {
  let at = 0
  let untaken = 0
  let over = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const finish = (end: boolean): void => {
    over = true
    clearTimeout(timer)
    if (end) to.postMessage(null)
    to.close()
  }
  const pump = (): void => {
    while (at < bytes.byteLength && untaken < WINDOW) {
      const piece = bytes.slice(at, at + PIECE)
      at += piece.byteLength
      untaken += piece.byteLength
      to.postMessage(piece, [piece.buffer])
    }
    if (at >= bytes.byteLength) { finish(true); return }
    clearTimeout(timer)
    timer = setTimeout(() => { gaveUp(`the program took nothing for ${IDLE / 1000} s`); finish(true) }, IDLE)
  }
  to.onmessage = ({ data }: { data: unknown }) => {
    if (over) return
    if (data === false) { finish(false); return }
    if (typeof data !== 'number' || !(data > 0)) return
    untaken = Math.max(0, untaken - data)
    pump()
  }
  // A program that ends says nothing more.
  to.addEventListener('close', () => { if (!over) finish(false) })
  pump()
}
