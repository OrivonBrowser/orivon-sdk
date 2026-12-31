// A dialog drawn before the window it is a dialog of: xdg_toplevel.set_parent came while neither was mapped.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

describe('a dialog that draws before its parent', () => {
  it('hangs under it and is above it once the parent is drawn', async () => {
    const { server } = start()
    const program = new Program(server)
    const parent = await window(program, [], 64, false)
    const surface = program.request(parent.compositor, 'create_surface', { new: core.wlSurface })
    const xdg = program.request(parent.wm, 'get_xdg_surface', { new: shell.xdgSurface }, surface)
    const child = program.request(xdg, 'get_toplevel', { new: shell.xdgToplevel })
    program.request(child, 'set_parent', parent.toplevel)
    program.request(surface, 'commit')
    await program.settle()
    const show = async (of: number, on: number): Promise<void> => {
      program.request(of, 'ack_configure', program.of('configure').filter(e => e.id === of).at(-1)?.args[0] as number)
      program.request(on, 'attach', parent.buffer, 0, 0)
      program.request(on, 'commit')
      await program.settle()
    }
    await show(xdg, surface)
    await show(parent.xdg, parent.surface)
    const [under, over] = server.windows.toplevels
    expect(server.windows.toplevels).toHaveLength(2)
    expect(under?.parent).toBeUndefined()
    expect(over?.parent).toBe(under)
    expect(over?.active).toBe(true)
  })
})

describe('a second window that draws before the first', () => {
  it('stays above it: the first fills the canvas and would cover it whole', async () => {
    const { server } = start()
    server.resize(400, 300, 1)
    const program = new Program(server)
    const first = await window(program, [], 64, false)
    const second = await window(program)
    program.request(first.xdg, 'ack_configure', program.of('configure').filter(e => e.id === first.xdg).at(-1)?.args[0] as number)
    program.request(first.surface, 'attach', first.buffer, 0, 0)
    program.request(first.surface, 'commit')
    await program.settle()
    expect(server.windows.toplevels.map(w => [w.maximized, server.windows.hidden(w)])).toEqual([[true, false], [false, false]])
    expect(server.windows.toplevels[1]?.surface.toplevel?.resource.id).toBe(second.toplevel)
  })
})
