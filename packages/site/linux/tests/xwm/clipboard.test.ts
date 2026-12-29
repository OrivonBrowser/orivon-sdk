// The shared clipboard: each side hears what the others copied, never its own, and the newest wins.
import { describe, expect, it } from 'vitest'
import { clipboardHub } from '../../src/display/xwm/clipboard.js'
import type { ClipboardLink } from '../../src/seams.js'

function make (): { page: ClipboardLink, offers: string[][], told: string[], hub: ReturnType<typeof clipboardHub> } {
  const offers: string[][] = []
  const told: string[] = []
  const page: ClipboardLink = { offered: (types) => { offers.push(types) }, outside: undefined }
  return { page, offers, told, hub: clipboardHub(page, () => { told.push('x') }, () => { told.push('wayland') }) }
}
const read = async (): Promise<Uint8Array> => new Uint8Array(0)

describe('the clipboard of Wayland programs, X programs and the page', () => {
  it('gives a Wayland copy to the X programs and the page, not back to Wayland', () => {
    const { hub, offers, told } = make()
    hub.wayland.offered(['a/b'], read)
    expect(offers).toEqual([['a/b']])
    expect(told).toEqual(['x'])
    expect(hub.x.outside?.types).toEqual(['a/b'])
    expect(hub.wayland.outside).toBeUndefined()
  })

  it('gives an X copy to the Wayland programs, not back to X', () => {
    const { hub, told } = make()
    hub.x.offered(['c/d'], read)
    expect(told).toEqual(['wayland'])
    expect(hub.wayland.outside?.types).toEqual(['c/d'])
    expect(hub.x.outside).toBeUndefined()
  })

  it('gives what the page pasted to both sides, over an older copy', () => {
    const { page, hub } = make()
    hub.x.offered(['c/d'], read)
    page.outside = { types: ['text/plain'], read }
    expect(hub.wayland.outside).toBe(page.outside)
    expect(hub.x.outside).toBe(page.outside)
  })
})
