// What WebGPU wants the two stages and the attachments of a pipeline to agree about and Vulkan does not: each is worked
// out here and given to the translator, which writes the shader so (gpu/vk/naga: widen.rs, outputs.rs, packed.rs).

import type { Format } from './formats.ts'
import type { Agreed, EntryPoint } from './naga.ts'

const triples = (e: EntryPoint): number[][] => Array.from({ length: (e.passed?.length ?? 0) / 3 }, (_, i) => e.passed?.slice(i * 3, i * 3 + 3) ?? [])

/** (location, components) of what a vertex stage hands on: a fragment stage may take fewer. */
export const widthsOf = (vertex: EntryPoint): number[] => triples(vertex).flatMap(([at, n]) => [at as number, n as number])

/** (location, interpolation) of what the fragment stage reads otherwise than the vertex stage hands it on: Vulkan goes
 *  by the fragment stage. */
export function otherwise (vertex: EntryPoint, fragment: EntryPoint): number[] {
  const given = new Map(triples(vertex).map(([at, , how]) => [at, how]))
  return triples(fragment).flatMap(([at, , how]) => given.has(at) && given.get(at) !== how ? [at as number, how as number] : [])
}

/** (location, 1 where signed) of the attachments that hold integers: a shader may write either kind to either. */
export const signsOf = (colors: (Format | undefined)[]): number[] =>
  colors.flatMap((c, i) => c === undefined || c.sample === 'float' ? [] : [i, c.sample === 'sint' ? 1 : 0])

/** The formats a storage image may have, in the order of gpu/vk/naga/src/formats.rs. */
export const STORED: GPUTextureFormat[] = ['rgba8unorm', 'bgra8unorm', 'rgba8snorm', 'rgba8uint', 'rgba8sint', 'rgba16uint', 'rgba16sint', 'rgba16float', 'r32uint', 'r32sint',
  'r32float', 'rg32uint', 'rg32sint', 'rg32float', 'rgba32uint', 'rgba32sint', 'rgba32float', 'rgb10a2uint', 'rgb10a2unorm', 'rg11b10ufloat', 'r16float']

const numbers = (format: GPUTextureFormat): string => format.endsWith('uint') ? 'uint' : format.endsWith('sint') ? 'sint' : 'float'

/** The place in STORED of the format of a view, where the shader declares another of the same kind of numbers. */
export function storedAs (own: GPUTextureFormat, declared: GPUTextureFormat): number | undefined {
  const at = STORED.indexOf(own)
  return own === declared || at < 0 || numbers(own) !== numbers(declared) ? undefined : at
}

export const formatsOf = (formats: ReadonlyMap<string, number>): Agreed =>
  formats.size === 0 ? {} : { formats: [...formats].flatMap(([at, n]) => [...at.split('.').map(Number), n]) }
