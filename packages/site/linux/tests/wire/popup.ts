// A window that has had a press, and a popup over it that grabs: a program's side, for the tests of input around it.
import * as core from '../../src/display/wire/gen/core.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

export type Input = Parameters<ReturnType<typeof start>['server']['input']>[0]
export const press = (code: number): Input => ({ type: 'key', down: true, code, time: 1 })
export const lift = (code: number): Input => ({ type: 'key', down: false, code, time: 2 })
export const after = async (ms: number): Promise<void> => { await new Promise(resolve => setTimeout(resolve, ms)) }

/** A window that has had a press, and a popup over it that grabs and is mapped: it has the keyboard. */
export async function completions (map = true): Promise<{ server: ReturnType<typeof start>['server'], program: Program, map: () => Promise<void>, parent: number, surface: number, close: () => void, answer: () => Promise<void> }> {
  const { server } = start()
  const program = new Program(server)
  const scene = await window(program, [], 64)
  program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
  program.request(scene.seat, 'get_keyboard', { new: core.wlKeyboard })
  await program.settle()
  server.input(press(1))
  server.input(lift(1))
  await program.settle()
  const serial = program.of('key').at(0)?.args[0] as number
  const positioner = program.request(scene.wm, 'create_positioner', { new: shell.xdgPositioner })
  program.request(positioner, 'set_size', 40, 20)
  program.request(positioner, 'set_anchor_rect', 0, 0, 10, 10)
  const surface = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
  const xdg = program.request(scene.wm, 'get_xdg_surface', { new: shell.xdgSurface }, surface)
  const popup = program.request(xdg, 'get_popup', { new: shell.xdgPopup }, scene.xdg, positioner)
  program.request(popup, 'grab', scene.seat, serial)
  program.request(surface, 'commit')
  await program.settle()
  const show = async (): Promise<void> => {
    program.request(xdg, 'ack_configure', program.of('configure').filter(e => e.id === xdg).at(-1)?.args[0] as number)
    program.request(surface, 'attach', scene.buffer, 0, 0)
    program.request(surface, 'commit')
    await program.settle()
  }
  if (map) await show()
  return {
    server,
    program,
    map: show,
    parent: scene.surface,
    surface,
    close: () => { program.request(popup, 'destroy'); program.request(xdg, 'destroy'); program.request(surface, 'destroy') },
    answer: async () => {
      program.request(scene.wm, 'pong', program.of('ping').at(-1)?.args[0] as number)
      await program.settle()
    }
  }
}
