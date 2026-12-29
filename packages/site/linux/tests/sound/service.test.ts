// Sound as a service of openDisplay: nothing is made until a program connects, what it said meanwhile is not lost, and a
// page that can give no sound refuses the program instead of leaving it to wait.
import { describe, expect, it, vi } from 'vitest'
import { soundService } from '../../src/sound/service.ts'
import type { Sound } from '../../src/sound/page.ts'
import type { FromKernel } from '../../src/sound/messages.ts'

const later = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 20))
const open: FromKernel = { type: 'open', connection: 1, pid: 1 }

function fake () {
  const attached: { program: number, early: readonly FromKernel[], port: MessagePort }[] = []
  const ended: number[] = []
  const sound = { attach: (port: MessagePort, program: number, early: readonly FromKernel[]) => { attached.push({ port, program, early }) }, ended: (p: number) => { ended.push(p) }, close: async () => {} }
  const start = vi.fn(async () => sound as unknown as Sound)
  return { attached, ended, start }
}

describe('the sound service', () => {
  it('makes nothing for a program that never connects', async () => {
    const { start } = fake()
    const service = soundService('/p', undefined, start)
    const { port1 } = new MessageChannel()
    service.connect(port1, 1)
    await later()
    expect(start).not.toHaveBeenCalled()
    service.close()
  })

  it('starts once, and hands on the port with what had arrived', async () => {
    const { start, attached, ended } = fake()
    const service = soundService('/p', undefined, start)
    const one = new MessageChannel(), two = new MessageChannel()
    service.connect(one.port1, 1)
    service.connect(two.port1, 2)
    one.port2.postMessage(open)
    await later()
    two.port2.postMessage(open)
    await later()
    expect(start).toHaveBeenCalledTimes(1)
    expect(attached.map(a => [a.program, a.early.length])).toEqual([[1, 1], [2, 1]])
    service.ended(1)
    expect(ended).toEqual([1])
    service.close()
  })

  it('closes the connection where there can be no sound', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const service = soundService('/p', undefined, async () => { throw new Error('no AudioContext') })
    const { port1, port2 } = new MessageChannel()
    const heard: unknown[] = []
    port2.onmessage = e => { heard.push(e.data) }
    service.connect(port1, 1)
    port2.postMessage(open)
    await later()
    expect(heard).toEqual([{ type: 'close', connection: 1 }])
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    service.close()
    port2.close()
  })
})
