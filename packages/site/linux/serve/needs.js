// @ts-check
// What a program can ever ask for, read from its module, so that a site does not carry what none of it can use.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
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

/**
 * Whether the program records sound, by the names it was built with: the simple API's read is linked only where a program
 * calls it. SDL links the other calls that record into every program that only plays, so it says so in "linux.microphone".
 */
export const records = (/** @type {Buffer} */ program) => program.includes('pa_simple_read') ||
  (!program.includes('SDL_Init') && (program.includes('pa_stream_connect_record') || program.includes('snd_pcm_readi')))
