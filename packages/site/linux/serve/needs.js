// @ts-check
// What a program can ever ask for, read from its module, so that a site does not carry what none of it can use.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { calls } from './calls.js'
import { walk } from './files.js'
import { imports } from './imports.js'

export const isModule = (/** @type {Uint8Array} */ bytes) => Buffer.from(bytes.subarray(0, 4)).toString('latin1') === '\0asm'

/** A program that imports no spawn and no exec can start no other: the C library has no other way to. Unreadable says yes. */
export function startsPrograms (/** @type {Uint8Array} */ program) {
  try {
    return imports(program).some((one) => /^proc_(spawn|exec)/.test(one.name))
  } catch {
    return true
  }
}

/** Whether the program is linked with the Vulkan driver, which names itself in what it says. */
export const usesVulkan = (/** @type {Buffer} */ program) => program.includes('orivon vulkan')

/** Whether the program is linked with GLib, whose callbacks the C library must cast (ORIVON_CALL_CASTS). */
export const usesGlib = (/** @type {Buffer} */ program) => program.includes('GLib-GObject')

/**
 * Whether the program, or any module among its files, answers `test`. A missing or unreadable one counts as a yes.
 * @param {string} program @param {string | undefined} folder @param {(bytes: Buffer) => boolean} test
 */
export function anyModule (program, folder, test) {
  if (!existsSync(program) || !statSync(program).isFile()) return true
  if (test(readFileSync(program))) return true
  if (folder === undefined) return false
  if (!existsSync(folder) || !statSync(folder).isDirectory()) return true
  return walk(folder).files.some((file) => {
    const bytes = readFileSync(join(resolve(folder), file))
    return isModule(bytes) && test(bytes)
  })
}

const RECORDING = ['pa_simple_read', 'pa_stream_connect_record', 'snd_pcm_readi', 'snd_pcm_readn']

/**
 * Whether the program records sound, by what it calls: the recording calls are in every program linked with the sound
 * libraries. SDL links the others into every program that only plays, so it says so in "linux.microphone". A module that
 * cannot be read, or one that only names such a call without having the function, counts by the name alone.
 */
export function records (/** @type {Buffer} */ program) {
  const named = RECORDING.filter((name) => program.includes(name))
  if (named.length === 0) return false
  const sdl = program.includes('SDL_Init')
  const byName = () => named.includes('pa_simple_read') || (!sdl && named.length > 0)
  let found
  try {
    found = calls(program, (name) => RECORDING.includes(name) || name === 'snd_pcm_open')
  } catch {
    return byName()
  }
  const has = new Map([...found.names].map(([index, name]) => [name, index]))
  if (named.some((name) => !has.has(name))) return byName()
  const from = (/** @type {string} */ name) => [...(found.callers.get(has.get(name) ?? -1) ?? [])].map((index) => found.names.get(index) ?? '')
  if (from('pa_simple_read').length > 0) return true
  if (sdl) return false
  // The simple API's opening reaches the record stream whichever way it was asked to open, and so does ALSA's own
  // plugin for PulseAudio, a function of no name, in every program that has ALSA.
  const own = from('pa_stream_connect_record').filter((name) => !name.startsWith('pa_simple_new')).length
  return from('snd_pcm_readi').length + from('snd_pcm_readn').length > 0 || own > (has.has('snd_pcm_open') ? 1 : 0)
}