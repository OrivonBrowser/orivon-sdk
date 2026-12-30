// translate.mjs <naga.wasm> <work folder>: each shader of shaders/ compiled, translated as the display Worker does it
// and judged by what was written. One line a claim: `ok id` or `not ok id seen`.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const [wasm, work] = process.argv.slice(2)
const here = import.meta.dirname
mkdirSync(work, { recursive: true })
const { instance } = await WebAssembly.instantiate(readFileSync(wasm), {})
const x = instance.exports

function translate (name, swizzles = []) {
  const spv = join(work, `${name}.spv`)
  execFileSync('glslangValidator', ['-V', '--target-env', 'vulkan1.1', join(here, 'shaders', `${name}.comp`), '-o', spv], { stdio: 'ignore' })
  const bytes = readFileSync(spv)
  const words = new Uint32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))
  const give = (list) => { const at = x.vk_alloc(Math.max(list.length, 1) * 4); new Uint32Array(x.memory.buffer, at, list.length).set(list); return at }
  const extra = [0, swizzles.length / 3, ...swizzles]
  const code = give(words); const spec = give([]); const more = give(extra)
  const out = x.vk_translate(code, words.length, spec, 0, more, extra.length, 0)
  const length = new DataView(x.memory.buffer).getUint32(out, true)
  return JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, out + 4, length).slice()))
}

function claim (id, got, good) {
  const seen = got.ok ? got.wgsl : got.error
  console.log(good(got) ? `ok ${id}` : `not ok ${id} ${seen.replaceAll('\n', ' ').slice(0, 200)}`)
  if (!good(got)) process.exitCode = 1
}

// The branch on the invocation's number is still that: an `if` around no barrier is left alone.
const kept = (got) => got.ok && /if \(\(?_e\d+ < 2u\)?\)/.test(got.wgsl)
claim('f5-inner-loop-keeps-its-condition', translate('inner_loop'), kept)
claim('f5-inner-switch-keeps-its-condition', translate('inner_switch'), kept)
claim('f6-label-shared-with-default', translate('default_shared'), (got) => got.ok && !/case 0, 2/.test(got.wgsl))
claim('f6-into-a-default-that-is-last', translate('into_default_last'), (got) => got.ok)
claim('f6-into-a-default-not-last-is-refused', translate('into_default_first'), (got) => !got.ok && /falls through into default/.test(got.error))
claim('f8-atomic-load-alone-is-read-write', translate('atomic_load'), (got) => got.ok && /var<storage, read_write> \w+: Atom_1;/.test(got.wgsl))
claim('f7-integer-gather-at-a-corner', translate('integer_texture'), (got) => got.ok && /textureGather/.test(got.wgsl) && !/>= 0\.5/.test(got.wgsl))
// The view's red is its green, and its green is zero.
claim('f23-integer-texture-with-a-swizzled-view', translate('integer_texture', [0, 16, 1 | (4 << 3) | (2 << 6) | (3 << 9)]), (got) => got.ok && /textureGather\(1i?,/.test(got.wgsl))
// A level asked for by number is the nearest one, as a nearest mipmap filter takes it.
claim('f22-integer-level-is-rounded', translate('integer_level'), (got) => got.ok && /\+ 0\.5f?\)/.test(got.wgsl))
