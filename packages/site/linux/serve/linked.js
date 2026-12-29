// @ts-check
// Whether the graphics libraries a program is linked with are the ones the page takes. Each library says
// its version first (gpu/protocol.h), a string the module holds, so it is read here before anybody opens the page.
import { PROTOCOL } from './protocol.js'

const WORD = /orivon-protocol-(gl|vk):(\d+)\.([0-9a-f]{8})/g
// What the libraries have always said where there is no display, those from before they had versions too.
const UNVERSIONED = 'orivon-gpu: ORIVON_GPU names no display'

// The sentences of src/display/hello.ts, which the page says of the same program (tests/versions holds them alike).
const NAMES = {
  gl: { library: 'OpenGL', lacks: 'OpenGL', again: 'npx orivon-sdk linux libs add gl, then npx orivon-sdk build' },
  vk: { library: 'Vulkan', lacks: 'Vulkan device', again: 'npx orivon-sdk linux libs add vulkan, then npx orivon-sdk build' }
}

/** @param {'gl' | 'vk'} api @param {boolean} older */
function sentence (api, older) {
  const { library, lacks, again } = NAMES[api]
  return older
    ? `the program is older than the page: its ${library} library does not match, so it gets no ${lacks}. Link the program again (${again})`
    : `the page is older than the program: its ${library} decoder does not match, so the program gets no ${lacks}. Update the page (npm i orivon-sdk@latest, then npx orivon-sdk build) and reload`
}

/**
 * What is wrong with the libraries in `bytes`, one module, or nothing.
 * @param {Buffer} bytes @returns {string | undefined}
 */
export function mismatch (bytes) {
  const said = [...bytes.toString('latin1').matchAll(WORD)]
  if (said.length === 0) return bytes.includes(UNVERSIONED) ? sentence(bytes.includes('orivon vulkan') ? 'vk' : 'gl', true) : undefined
  for (const [, word, made, sum] of said) {
    const api = /** @type {'gl' | 'vk'} */ (word)
    if (sum !== PROTOCOL[api].sum) return sentence(api, Number(made) <= PROTOCOL[api].made)
  }
  return undefined
}
