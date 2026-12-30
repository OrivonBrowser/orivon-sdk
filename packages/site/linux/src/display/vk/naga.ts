// The SPIR-V to WGSL translator (gpu/vk/naga), fetched and compiled at the first shader.

export interface Binding {
  group: number
  binding: number
  /** Of a buffer: the smallest range a binding of it may have. */
  size?: number
  type: 'uniform' | 'storage' | 'read-only-storage' | 'sampler' | 'texture' | 'storage-texture' | 'none'
  comparison?: boolean
  dim?: GPUTextureViewDimension
  sample?: 'float' | 'sint' | 'uint' | 'depth'
  multi?: boolean
  access?: 'read-only' | 'write-only' | 'read-write'
  format?: GPUTextureFormat
}

/** `used` and `written` are places in `bindings`. */
export interface EntryPoint { name: string, stage: 'vertex' | 'fragment' | 'compute', workgroup: [number, number, number], used: number[], written: number[], outputs?: number[] }

/** `warnings`: what was translated and is not as Vulkan has it. `zeroBase`: the shader reads gl_BaseVertex or gl_BaseInstance as 0. */
export interface Translated { warnings?: string[], zeroBase?: true, wgsl: string, push: 'uniform' | 'storage' | null, bindings: Binding[], entries: EntryPoint[] }

interface Exports {
  memory: WebAssembly.Memory
  vk_version?: () => number
  vk_alloc: (len: number) => number
  vk_free: (at: number, len: number) => void
  vk_translate: (code: number, words: number, spec: number, pairs: number, extra: number, extras: number, flags: number) => number
}

/** VERSION of gpu/vk/naga: a module built from other sources is refused. */
export const TRANSLATOR_VERSION = 3

/** A naga.wasm that does not go with this decoder. */
export class OtherBuild extends Error {}

export const NO_FLIP = 1
/** The viewport's depth runs from far to near: the vertex shader turns z over. */
export const REVERSE_Z = 2

/** `arrays` and `swizzles` are triples: (set, binding, first place) and (set, WGSL binding, swizzle); `widths` are pairs:
 *  (location, components) of the vertex outputs a fragment shader reads. */
export type Translator = (code: Uint32Array, spec: [number, number][], flags: number, arrays: number[], swizzles: number[], widths?: number[]) => Translated

export function translatorOf (instance: WebAssembly.Instance): Translator {
  const x = instance.exports as unknown as Exports
  const version = x.vk_version?.() ?? 0
  if (version !== TRANSLATOR_VERSION) throw new OtherBuild(`naga.wasm is version ${version} and this decoder needs ${TRANSLATOR_VERSION}: build both from the same sources (gpu/vk/naga/build.sh)`)
  const give = (words: ArrayLike<number>): number => {
    const at = x.vk_alloc(words.length * 4)
    if (at === 0) throw new Error('out of memory for a shader')
    new Uint32Array(x.memory.buffer, at, words.length).set(words)
    return at
  }
  const said = new Set<string>()
  return (code, spec, flags, arrays, swizzles, widths = []) => {
    const extra = [arrays.length / 3, ...arrays, swizzles.length / 3, ...swizzles, widths.length / 2, ...widths]
    const at = give(code)
    const pairs = give(spec.flat())
    const more = give(extra)
    const out = x.vk_translate(at, code.length, pairs, spec.length, more, extra.length, flags)
    x.vk_free(at, code.byteLength)
    x.vk_free(pairs, spec.length * 8)
    x.vk_free(more, extra.length * 4)
    if (out === 0) throw new Error('out of memory for a shader')
    const length = new DataView(x.memory.buffer).getUint32(out, true)
    const json = new TextDecoder().decode(new Uint8Array(x.memory.buffer, out + 4, length).slice())
    x.vk_free(out, length + 4)
    const result = JSON.parse(json) as ({ ok: true } & Translated) | { ok: false, error: string }
    if (!result.ok) throw new Error(result.error)
    for (const warning of result.warnings ?? []) {
      if (!said.has(warning)) console.warn(`orivon vulkan: ${warning}`)
      said.add(warning)
    }
    return result
  }
}

export async function loadTranslator (url: string): Promise<Translator> {
  const module = await WebAssembly.compileStreaming(fetch(url))
  return lasting(() => translatorOf(new WebAssembly.Instance(module, {})))
}

/** A translator made anew after a shader that broke off in the middle: every program's shaders go through the one. */
export function lasting (make: () => Translator): Translator {
  let translate: Translator | undefined
  return (...args) => {
    translate ??= make()
    try {
      return translate(...args)
    } catch (e) {
      // A trap, or a shader nested deeper than the stack, leaves the instance as it was in the middle: the next gets a new one.
      if (e instanceof WebAssembly.RuntimeError || e instanceof RangeError) translate = undefined
      throw e
    }
  }
}
