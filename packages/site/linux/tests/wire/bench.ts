// What one frame of a window costs the server: attach, damage, frame, commit, and the events back.
// `esbuild tests/wire/bench.ts --bundle --platform=node --format=esm | node --input-type=module`
import * as core from '../../src/display/wire/gen/core.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

const FRAMES = 20000
const { server, renderer } = start()
const program = new Program(server)
const scene = await window(program)
const run = async (): Promise<number> => {
  const began = performance.now()
  for (let i = 0; i < FRAMES; i++) {
    program.request(scene.surface, 'attach', scene.buffer, 0, 0)
    program.request(scene.surface, 'damage_buffer', 0, 0, 64, 64)
    program.request(scene.surface, 'frame', { new: core.wlCallback })
    program.request(scene.surface, 'commit')
    program.send()
    await null
    renderer.frame(i * 16)
    await null
  }
  return (performance.now() - began) / FRAMES * 1000
}
await run()
console.log(`${(await run()).toFixed(1)} us a frame, the test program's own encoding and decoding included`)
