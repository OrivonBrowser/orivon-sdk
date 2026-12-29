// A window made by a test program, up to its first buffer.
import * as core from '../../src/display/wire/gen/core.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import { type Program, memoryFile } from './program.js'

export interface Scene { compositor: number, wm: number, shm: number, seat: number, pool: number, surface: number, xdg: number, toplevel: number, buffer: number, globals: Record<string, number> }

export async function window (program: Program, more: readonly string[] = [], size = 64, map = true): Promise<Scene> {
  const globals = await program.bind(['wl_compositor', 'wl_shm', 'xdg_wm_base', 'wl_seat', ...more])
  const compositor = globals.wl_compositor as number, shm = globals.wl_shm as number, wm = globals.xdg_wm_base as number, seat = globals.wl_seat as number
  const pool = program.request(shm, 'create_pool', { new: core.wlShmPool }, memoryFile(7, 65536), 65536)
  const surface = program.request(compositor, 'create_surface', { new: core.wlSurface })
  const xdg = program.request(wm, 'get_xdg_surface', { new: shell.xdgSurface }, surface)
  const toplevel = program.request(xdg, 'get_toplevel', { new: shell.xdgToplevel })
  program.request(surface, 'commit')
  await program.settle()
  const buffer = program.request(pool, 'create_buffer', { new: core.wlBuffer }, 0, size, size, size * 4, 0)
  if (map) {
    program.request(xdg, 'ack_configure', program.of('configure').at(-1)?.args[0] as number)
    program.request(surface, 'attach', buffer, 0, 0)
    program.request(surface, 'commit')
    await program.settle()
  }
  return { compositor, wm, shm, seat, pool, surface, xdg, toplevel, buffer, globals }
}
