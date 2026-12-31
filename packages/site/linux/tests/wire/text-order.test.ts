// Text committed by an input method after keys: a busy program reads a commit the moment it comes and a key only in its
// turn, so the commit waits until the program has answered two pings, which it does with its event queue empty.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as input from '../../src/display/wire/gen/input.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

async function typing () {
  const { server } = start()
  const program = new Program(server)
  const scene = await window(program, ['zwp_text_input_manager_v3'])
  const field = program.request(scene.globals.zwp_text_input_manager_v3 as number, 'get_text_input', { new: input.zwpTextInputV3 }, scene.seat)
  program.request(scene.seat, 'get_keyboard', { new: core.wlKeyboard })
  program.request(field, 'enable')
  program.request(field, 'commit')
  await program.settle()
  const pings = (): number[] => program.of('ping').map(e => e.args[0] as number)
  const answer = async (): Promise<void> => { program.request(scene.wm, 'pong', pings().at(-1) as number); await program.settle() }
  const got = (): unknown[] => program.events.filter(e => e.name === 'key' || e.name === 'commit_string').map(e => e.name === 'key' ? e.args[2] : e.args[0])
  const key = (code: number): void => {
    server.input({ type: 'key', down: true, code, time: 1 })
    server.input({ type: 'key', down: false, code, time: 1 })
  }
  return { server, program, key, got, answer, pings, commit: (text: string) => { server.input({ type: 'text', kind: 'commit', text, cursor: text.length }) } }
}

describe('text that follows keys', () => {
  it('waits for the program to have handled them, and what comes after it waits behind', async () => {
    const t = await typing()
    t.key(30)
    t.commit('é')
    t.key(31)
    await t.program.settle()
    expect(t.got()).toEqual([30, 30])
    await t.answer()
    expect(t.got()).toEqual([30, 30])
    await t.answer()
    expect(t.got()).toEqual([30, 30, 'é', 31, 31])
  })

  it('waits again behind keys that waited themselves', async () => {
    const t = await typing()
    t.key(30)
    t.commit('é')
    t.key(31)
    t.commit('ö')
    await t.program.settle()
    await t.answer()
    await t.answer()
    expect(t.got()).toEqual([30, 30, 'é', 31, 31])
    await t.answer()
    await t.answer()
    expect(t.got()).toEqual([30, 30, 'é', 31, 31, 'ö'])
  })

  it('goes at once where no key is on its way', async () => {
    const t = await typing()
    t.commit('é')
    await t.program.settle()
    expect(t.got()).toEqual(['é'])
    expect(t.pings()).toEqual([])
  })

  it('goes in the end to a program that does not answer', async () => {
    const t = await typing()
    t.key(30)
    t.commit('é')
    await new Promise(resolve => setTimeout(resolve, 2100))
    await t.program.settle()
    expect(t.got()).toEqual([30, 30, 'é'])
  })
})
