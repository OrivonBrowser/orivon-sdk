// A program that ends, however far it had got, leaves nothing in the display server: what is held afterwards is
// what was held before it came.
import { describe, expect, it } from 'vitest'
import { Program, start } from '../wire/program.js'
import { window } from '../wire/scene.js'
import { grown, held } from './held.js'
import { Random, seeds } from './random.js'
import { Fuzzer } from './wire-fuzz.js'

// The stand-in's records, the lines said, the last 32 presses, and the 2 s waits for a frame still on its way.
const KEPT = /renderer|said|presses|shell|report|frames\.waiting/

describe('a program that ends', () => {
  it('leaves the display as it was', { timeout: 600000 }, async () => {
    const left = new Map<string, number>()
    for (const seed of seeds(40)) {
      const random = new Random(seed)
      const { server, renderer } = start()
      const bystander = new Program(server, 2)
      await window(bystander)
      renderer.frame(1)
      const before = held(server, KEPT)
      const fuzzer = new Fuzzer(server, random, 1)
      const rounds = 1 + random.below(300)
      for (let round = 0; round < rounds; round++) {
        if (fuzzer.closed) fuzzer.open()
        for (let i = random.below(12); i >= 0; i--) fuzzer.one()
        fuzzer.send()
        if (random.chance(30)) server.input({ type: 'pointer', kind: random.pick(['move', 'down', 'up', 'leave']), x: random.below(800), y: random.below(600), button: random.below(3), time: round })
        if (random.chance(10)) server.input({ type: 'key', down: random.chance(50), code: random.below(100), time: round })
        if (random.chance(5)) server.input({ type: 'touch', kind: random.pick(['down', 'move', 'up', 'cancel']), id: random.below(3), x: random.below(800), y: random.below(600), time: round })
        if (random.chance(10)) renderer.frame(round)
        if (round % 50 === 0) await new Promise(resolve => setTimeout(resolve, 0))
      }
      server.ended(1)
      await new Promise(resolve => setTimeout(resolve, 0))
      for (const one of grown(before, held(server, KEPT))) left.set(one.replace(/ .*/, ''), seed)
    }
    expect([...left]).toEqual([])
  })
})
