// The window manager against a stand-in X server.
import { describe, expect, it } from 'vitest'
import { StandInXServer } from './x-server.js'

describe('the window manager', () => {
  it('ends the full screen with the window that asked for it', async () => {
    const asked: boolean[] = []
    const x = new StandInXServer({ fullscreen: on => { asked.push(on) } })
    await x.manager.start()
    x.properties.set(`768:${x.atom('_NET_WM_STATE')}`, [x.atom('_NET_WM_STATE_FULLSCREEN')])
    await x.open(768)
    expect(asked).toEqual([true])
    x.event(18, [768, 768])
    await x.settle()
    expect(asked).toEqual([true, false])
  })

  it('ends the full screen when the X server is gone', async () => {
    const asked: boolean[] = []
    const x = new StandInXServer({ fullscreen: on => { asked.push(on) } })
    await x.manager.start()
    x.properties.set(`768:${x.atom('_NET_WM_STATE')}`, [x.atom('_NET_WM_STATE_FULLSCREEN')])
    await x.open(768)
    x.manager.end()
    expect(asked).toEqual([true, false])
  })

  it('asks nothing for a property it does not read, such as the time of the last key', async () => {
    const x = new StandInXServer({})
    await x.manager.start()
    await x.open(768)
    const before = x.asked.length
    for (let key = 0; key < 10; key++) x.event(28, [768, x.atom('_NET_WM_USER_TIME')])
    await x.settle()
    expect(x.asked.length - before).toBe(0)
    x.event(28, [768, x.atom('_NET_WM_NAME')])
    await x.settle()
    expect(x.asked.length - before).toBeGreaterThan(0)
  })
})
