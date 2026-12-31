// @ts-check
// What a program can ever ask for, read from its module, so that a site does not carry what none of it can use.
import { calls } from './calls.js'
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

/** The names a program's own loader opens libGL, libEGL or OpenGL ES by, and a string only the linked answer (gpu/opened.c) holds. */
const GL_NAMES = /** @type {const} */ ([['libGL.so', '-lGL'], ['libOpenGL.so', '-lGL'], ['libEGL.so', '-lEGL'], ['libGLESv2.so', '-lGLESv2']])

/** The flags to add where a program opens a GL library by name and none of them is linked into it: it would be told there is none. */
export function unlinkedGl (/** @type {Buffer} */ program) {
  if (program.includes('libwayland-egl\0')) return []
  return [...new Set(GL_NAMES.filter(([name]) => program.includes(name)).map(([, flag]) => flag))]
}

/**
 * Whether libxkbcommon is in the program for nothing: the table that answers a program's own `dlopen` (gpu/opened.c) links
 * it into programs that never read a key. One that uses it names the library's file, or calls it itself. A module that
 * cannot be read counts as using it.
 */
function keyboardUnused (/** @type {Buffer} */ program) {
  if (!program.includes('libxkbcommon\0') || program.includes('libxkbcommon.so')) return false
  try {
    const { names, callers } = calls(program, (name) => name === 'xkb_context_new')
    return [...names.values()].includes('xkb_context_new') && ![...callers.values()].some((from) => [...from].some((index) => index !== -1))
  } catch {
    return false
  }
}

/** Whether the program uses libxkbcommon, which makes no context, and so reads no key, where its data folder is missing. */
export const asksForKeyboardFolder = (/** @type {Buffer} */ program) => (program.includes('XKB_CONFIG_ROOT') || program.includes('share/X11/xkb')) && !keyboardUnused(program)

/** Whether the program composes keys itself (Qt): it names the variable that points at a Compose file. */
export const asksForCompose = (/** @type {Buffer} */ program) => program.includes('XCOMPOSEFILE') && !keyboardUnused(program)

/**
 * Whether the program makes a keymap of its own from a layout's name (GTK, imv), before the display's arrives: it stops
 * where the keyboard data is not there. Only what it calls says so, as the function's name is in every program with
 * libxkbcommon. A module that names no function counts as making none.
 */
export function makesKeymaps (/** @type {Buffer} */ program) {
  if (program.includes('GTK_THEME')) return true
  const name = 'xkb_keymap_new_from_names'
  if (!program.includes(name) || keyboardUnused(program)) return false
  try {
    const { names, callers } = calls(program, (each) => each === name)
    const from = [...callers.values()].flatMap((each) => [...each])
    // Qt makes one only where a key comes before a keymap, and the display sends its keymap first. What else counts beside
    // it is a call: the table of a program with GL or Wayland (gpu/opened.c) takes the function's address in each.
    const isQt = (/** @type {number} */ index) => names.get(index)?.includes('createDefaultKeymap') === true
    return from.some(isQt) ? from.some((index) => index !== -1 && !isQt(index)) : from.length > 0
  } catch {
    return false
  }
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