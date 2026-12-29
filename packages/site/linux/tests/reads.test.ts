// A memory file a program filled with write() and never mapped has no view: the display and the bus ask the kernel
// for its bytes, and go on when they come.
import { describe, expect, it } from 'vitest'
import { Bus } from '../src/session/bus/bus.js'
import * as core from '../src/display/wire/gen/core.js'
import * as shell from '../src/display/wire/gen/shell.js'
import { METHOD_CALL } from '../src/session/wire/message.js'
import type { PassedFile, ToHost } from '../src/seams.js'
import { Client } from './session/client.js'
import { Program, start } from './wire/program.js'

type Read = Extract<ToHost, { type: 'read' }>
const reads = (sent: readonly ToHost[]): Read[] => sent.filter((m): m is Read => m.type === 'read')
const unmapped = (file: number, size: number): PassedFile => ({ file, kind: 'memory', size, views: [] })

describe('a shm pool that was only written', () => {
  it('is read before its commit is shown', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const globals = await program.bind(['wl_compositor', 'wl_shm', 'xdg_wm_base'])
    const pool = program.request(globals.wl_shm as number, 'create_pool', { new: core.wlShmPool }, { file: unmapped(9, 64) }, 64)
    const surface = program.request(globals.wl_compositor as number, 'create_surface', { new: core.wlSurface })
    const xdg = program.request(globals.xdg_wm_base as number, 'get_xdg_surface', { new: shell.xdgSurface }, surface)
    program.request(xdg, 'get_toplevel', { new: shell.xdgToplevel })
    program.request(surface, 'commit')
    await program.settle()
    const buffer = program.request(pool, 'create_buffer', { new: core.wlBuffer }, 0, 4, 4, 16, 0)
    program.request(xdg, 'ack_configure', program.of('configure').at(-1)?.args[0] as number)
    program.request(surface, 'attach', buffer, 0, 0)
    program.request(surface, 'commit')
    await program.settle()
    expect(reads(program.sent)).toEqual([{ type: 'read', file: 9, offset: 0, length: 64 }])
    expect(renderer.uploads).toBe(0)
    program.host({ type: 'bytes', file: 9, offset: 0, bytes: new Uint8Array(64).fill(7) })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(renderer.uploads).toBe(1)
    const content = [...renderer.surfaces.values()].find((s) => s.content !== undefined)?.content
    const view = content?.kind === 'pixels' ? content.views()[0] : undefined
    expect(view && new Uint8Array(view.memory.buffer, view.address, 64)).toEqual(new Uint8Array(64).fill(7))
  })
})

describe('a memory file handed over the bus', () => {
  it('is read, and arrives with its bytes', async () => {
    const bus = new Bus({ report: () => {} })
    const from = await new Client(bus).hello()
    const to = await new Client(bus).hello()
    from.send({ type: METHOD_CALL, destination: to.unique, path: '/a', interface: 'a.b', member: 'M' }, 'h', [0], [unmapped(3, 5)])
    // A message behind it waits its turn.
    const ping = from.send({ type: METHOD_CALL, destination: to.unique, path: '/a', interface: 'a.b', member: 'After' })
    expect(reads(from.sent)).toEqual([{ type: 'read', file: 3, offset: 0, length: 5 }])
    expect(to.received.some((m) => m.member === 'M' || m.member === 'After')).toBe(false)
    from.tell({ type: 'bytes', file: 3, offset: 0, bytes: new TextEncoder().encode('hello') })
    await to.until(() => to.received.find((m) => m.serial === ping))
    expect(to.received.filter((m) => m.member !== undefined && m.path === '/a').map((m) => m.member)).toEqual(['M', 'After'])
    const data = to.sent.flatMap((m) => m.type === 'data' ? m.files : [])[0]
    expect(data?.kind === 'memory' && new TextDecoder().decode(data.bytes)).toBe('hello')
    expect(from.sent).toContainEqual({ type: 'release', file: 3 })
  })
})
