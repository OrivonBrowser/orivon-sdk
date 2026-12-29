// The frames a program draws and the commits that show them come over two connections: the decoder that draws counts
// what the display has not taken yet, and holds its program there.
import { describe, it, expect } from 'vitest'
import { Sent } from '../../src/display/decoder/frames.ts'
import { Frames } from '../../src/display/wire/types.ts'

const bitmap = (): ImageBitmap => ({ close: () => {} }) as unknown as ImageBitmap
const token = (conn: number, n: number): number => conn * 2 ** 32 + n

/** A decoder's side and the display's, joined as the two Workers' messages join them. */
function joined (): { sent: Sent, frames: Frames } {
  const frames = new Frames()
  const sent: Sent = new Sent(m => { if (m.type === 'frame') frames.set(m.token, m.bitmap, () => { sent.shown(m.token) }) })
  return { sent, frames }
}

describe('frames not yet shown', () => {
  it('hold the program back once it is three ahead, until a commit takes one', async () => {
    const { sent, frames } = joined()
    for (let n = 0; n < 2; n++) sent.set(token(1, n), bitmap())
    expect(sent.room(1)).toBeUndefined()
    sent.set(token(1, 2), bitmap())
    let free = false
    const waited = sent.room(1, 60000)!.then(() => { free = true })
    expect(sent.room(2)).toBeUndefined()    // another program is not held
    await Promise.resolve()
    expect(free).toBe(false)
    frames.take(token(1, 0))
    await waited
    expect(free).toBe(true)
  })

  it('let go of a program that never commits what it draws', async () => {
    const { sent } = joined()
    for (let n = 0; n < 3; n++) sent.set(token(1, n), bitmap())
    await sent.room(1, 5)
  })
})
