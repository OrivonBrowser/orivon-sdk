// What a program asks of the window manager through ICCCM and the extended hints, against a stand-in X server.
import { describe, expect, it } from 'vitest'
import { StandInXServer } from './x-server.js'

const ICONIC = [3, 0], NORMAL = [1, 0]
const MAP = 8, UNMAP = 10, FOCUS = 42, SEND = 25

async function started (shell: ConstructorParameters<typeof StandInXServer>[0] = {}): Promise<StandInXServer> {
  const x = new StandInXServer(shell)
  await x.manager.start()
  return x
}
const property = (x: StandInXServer, window: number, name: string, words: number[]): void => { x.properties.set(`${window}:${x.atom(name)}`, words) }
const fixed = (x: StandInXServer, window: number, atom: number, words: number[]): void => { x.properties.set(`${window}:${atom}`, words) }

describe('the window manager and what a program says', () => {
  it('does not stretch a window that cannot be as large as the canvas', async () => {
    const x = await started()
    // WM_NORMAL_HINTS: PMaxSize, 400 by 300.
    fixed(x, 768, 40, [32, 0, 0, 0, 0, 0, 0, 400, 300])
    await x.open(768)
    expect(x.written(768, '_NET_WM_STATE')).toEqual([])
  })

  it('leaves the keyboard alone where the input hint is off', async () => {
    const x = await started()
    fixed(x, 768, 35, [1, 0])
    await x.open(768)
    expect(x.targets(FOCUS)).not.toContain(768)
  })

  it('sends WM_TAKE_FOCUS and sets no focus for a globally active window', async () => {
    const x = await started()
    fixed(x, 768, 35, [1, 0])
    property(x, 768, 'WM_PROTOCOLS', [x.atom('WM_TAKE_FOCUS')])
    await x.open(768)
    expect(x.targets(FOCUS)).not.toContain(768)
    expect(x.targets(SEND)).toContain(768)
  })

  it('states what is added and removed of _NET_WM_STATE_MODAL', async () => {
    const x = await started()
    await x.open(768)
    x.message(768, '_NET_WM_STATE', [1, x.atom('_NET_WM_STATE_MODAL'), 0])
    await x.settle()
    expect(x.written(768, '_NET_WM_STATE')).toContain(x.atom('_NET_WM_STATE_MODAL'))
    x.message(768, '_NET_WM_STATE', [0, x.atom('_NET_WM_STATE_MODAL'), 0])
    await x.settle()
    expect(x.written(768, '_NET_WM_STATE')).not.toContain(x.atom('_NET_WM_STATE_MODAL'))
  })

  it('puts a window away for WM_CHANGE_STATE and brings it back', async () => {
    const away: number[] = []
    const x = await started({ iconify: id => { away.push(id) } })
    await x.open(768)
    x.message(768, 'WM_CHANGE_STATE', [3])
    await x.settle()
    expect(away).toEqual([768])
    expect(x.written(768, 'WM_STATE')).toEqual(ICONIC)
    expect(x.written(768, '_NET_WM_STATE')).toContain(x.atom('_NET_WM_STATE_HIDDEN'))
    expect(x.targets(UNMAP)).toContain(768)
    x.event(18, [768, 768])  // the manager's own unmap is not a withdrawal
    await x.settle()
    expect(x.written(256, '_NET_CLIENT_LIST')).toEqual([768])
    const maps = x.targets(MAP).length
    x.manager.restore(768)
    await x.settle()
    expect(x.targets(MAP).length).toBe(maps + 1)
    expect(x.written(768, 'WM_STATE')).toEqual(NORMAL)
  })

  it('brings an iconic window back when its program maps it', async () => {
    const x = await started()
    await x.open(768)
    x.message(768, 'WM_CHANGE_STATE', [3])
    await x.settle()
    x.event(20, [256, 768])
    await x.settle()
    expect(x.written(768, 'WM_STATE')).toEqual(NORMAL)
    expect(x.written(768, '_NET_WM_STATE')).not.toContain(x.atom('_NET_WM_STATE_HIDDEN'))
  })

  it('manages a window that was moved to the root after it was made', async () => {
    const x = await started()
    x.event(21, [256, 900, 256])  // ReparentNotify: to the root
    x.event(20, [256, 900])
    await x.settle()
    expect(x.targets(MAP)).toContain(900)
  })

  it('lists the stacking order apart from the order of mapping', async () => {
    const x = await started()
    await x.open(768)
    await x.open(769)
    x.message(768, '_NET_ACTIVE_WINDOW', [2])
    await x.settle()
    expect(x.written(256, '_NET_CLIENT_LIST')).toEqual([768, 769])
    expect(x.written(256, '_NET_CLIENT_LIST_STACKING')).toEqual([769, 768])
  })

  it('keeps a title bar over a maximized window that is not the one filling the canvas', async () => {
    const shown: Array<{ id: number, decorated: boolean, rect: { y: number, height: number } }> = []
    const x = await started({ show: window => { shown.push(window) } })
    await x.open(768)
    await x.open(769)
    x.message(769, '_NET_WM_STATE', [1, x.atom('_NET_WM_STATE_MAXIMIZED_VERT'), x.atom('_NET_WM_STATE_MAXIMIZED_HORZ')])
    await x.settle()
    expect(x.written(769, '_NET_FRAME_EXTENTS')).toEqual([0, 0, 30, 0])
    expect(x.written(768, '_NET_FRAME_EXTENTS')).toEqual([0, 0, 0, 0])
    const last = x.sent.findLast(b => b[0] === 12 && new DataView(b.buffer, b.byteOffset).getUint32(4, true) === 769 && b.length > 20)
    const view = new DataView((last as Uint8Array).buffer, (last as Uint8Array).byteOffset)
    expect([view.getUint32(16, true), view.getUint32(24, true)]).toEqual([30, 570])
  })

  it('raises on the display what its program raises, and restacks nothing the display would not show', async () => {
    const raised: number[] = []
    const keyboard: number[] = []
    const x = await started({ raise: id => { raised.push(id) }, activate: id => { keyboard.push(id) } })
    await x.open(768)
    await x.open(769)
    await x.open(770)
    raised.length = keyboard.length = 0
    // ConfigureRequest of 769: stack mode Above, then Below.
    const restack = async (window: number, mode: number): Promise<void> => {
      const before = x.sent.length
      x.packet(23, (view, bytes) => { bytes[1] = mode; view.setUint32(8, window, true); view.setUint16(26, 0x40, true) })
      await x.settle()
      // Of the ConfigureWindow that answers, none carries the asked mode, which for Below is 1.
      for (const sent of x.sent.slice(before).filter(b => b[0] === 12)) expect(new DataView(sent.buffer, sent.byteOffset).getUint32(sent.length - 4, true)).toBe(0)
    }
    await restack(769, 0)
    expect(raised).toEqual([769])
    expect(x.written(256, '_NET_CLIENT_LIST_STACKING')).toEqual([768, 770, 769])
    await restack(769, 1)
    expect(raised).toEqual([769])
    // The window that fills the canvas stays beneath, as the display draws it.
    await restack(768, 0)
    expect(raised).toEqual([769])
    // A raise gives nothing the keyboard: the person may be typing in another window.
    expect(keyboard).toEqual([])
  })

  it('tells the display the new title of a window that is put away', async () => {
    const titles: string[] = []
    const x = await started({ retitle: (_, title) => { titles.push(title) } })
    await x.open(768)
    x.message(768, 'WM_CHANGE_STATE', [3])
    await x.settle()
    // WM_NAME, "news"
    x.text.set(`768:39`, 'news')
    x.event(28, [768, 39])
    await x.settle()
    expect(titles).toEqual(['news'])
  })

  it('says nothing of a window that is destroyed while it is asked about', async () => {
    const said: string[] = []
    const x = await started({ report: text => { said.push(text) } })
    x.gone.add(768)
    await x.open(768)
    expect(said).toEqual([])
  })
})

describe('what the manager does itself to a window', () => {
  const away = async (x: StandInXServer, window: number): Promise<void> => { x.message(window, 'WM_CHANGE_STATE', [3]); await x.settle() }

  it('does not take the answer to its own unmap for a withdrawal, when the window is back already', async () => {
    const hidden: number[] = []
    const x = await started({ hide: id => { hidden.push(id) } })
    await x.open(768)
    // Put away and asked back before the server answers the unmap.
    x.message(768, 'WM_CHANGE_STATE', [3])
    x.message(768, '_NET_ACTIVE_WINDOW', [2])
    await x.settle()
    x.event(18, [768, 768])
    await x.settle()
    expect(hidden).toEqual([])
    expect(x.written(768, 'WM_STATE')).toEqual(NORMAL)
    expect(x.written(256, '_NET_CLIENT_LIST')).toEqual([768])
    // The program's own unmap, after that, is a withdrawal.
    x.event(18, [768, 768])
    await x.settle()
    expect(x.written(256, '_NET_CLIENT_LIST')).toEqual([])
  })

  it('leaves full screen when a full screen window is put away, and takes it again', async () => {
    const full: boolean[] = []
    const x = await started({ fullscreen: on => { full.push(on) } })
    await x.open(768)
    x.message(768, '_NET_WM_STATE', [1, x.atom('_NET_WM_STATE_FULLSCREEN'), 0])
    await x.settle()
    await away(x, 768)
    expect(full).toEqual([true, false])
    x.manager.restore(768)
    await x.settle()
    expect(full).toEqual([true, false, true])
  })

  it('takes nothing to full screen for a window that is put away', async () => {
    const full: boolean[] = []
    const x = await started({ fullscreen: on => { full.push(on) } })
    await x.open(768)
    await away(x, 768)
    x.message(768, '_NET_WM_STATE', [1, x.atom('_NET_WM_STATE_FULLSCREEN'), 0])
    await x.settle()
    expect(full).toEqual([])
  })

  it('manages an id that is used again before the old window was forgotten', async () => {
    const x = await started()
    await x.open(768)
    const maps = x.targets(MAP).length
    x.event(17, [768, 768])
    x.event(16, [256, 768, 0, 0x00400040])
    x.event(20, [256, 768])
    await x.settle()
    expect(x.targets(MAP).length).toBe(maps + 1)
    expect(x.written(256, '_NET_CLIENT_LIST')).toEqual([768])
  })
})

describe('a full screen window that is not maximized', () => {
  it('is raised in X when it takes the keyboard, as the display raises it', async () => {
    const x = await started()
    await x.open(768)
    await x.open(769)
    x.message(769, '_NET_WM_STATE', [1, x.atom('_NET_WM_STATE_FULLSCREEN'), 0])
    await x.settle()
    await x.open(770)
    x.manager.focus(769)
    await x.settle()
    expect(x.written(256, '_NET_CLIENT_LIST_STACKING')?.at(-1)).toBe(769)
  })
})
