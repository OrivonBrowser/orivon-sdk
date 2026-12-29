// The first word on ORIVON_GPU: the API, and the version of the library the program is linked with. A library and a
// page that do not match would draw nothing and say nothing, so such a program is refused with one line.
import { PROTOCOL } from './protocol.ts'

export type Api = keyof typeof PROTOCOL

/** What a library of this build says (gpu/protocol.h). */
export const hello = (api: Api): string => `${api} orivon-protocol-${api}:${PROTOCOL[api].made}.${PROTOCOL[api].sum}\n`

const NAMES: Record<Api, { library: string, lacks: string, again: string }> = {
  gl: { library: 'OpenGL', lacks: 'OpenGL', again: 'npx orivon-sdk linux libs add gl, then npx orivon-sdk build' },
  vk: { library: 'Vulkan', lacks: 'Vulkan device', again: 'npx orivon-sdk linux libs add vulkan, then npx orivon-sdk build' },
}

export const isApi = (word: string): word is Api => Object.hasOwn(PROTOCOL, word)

/** Why a program that says `word` after its API's name is not taken; nothing where it is. */
export function refusal (api: Api, word: string | undefined): string | undefined {
  const said = /^orivon-protocol-(gl|vk):(\d+)\.([0-9a-f]{8})$/.exec(word ?? '')
  const mine = PROTOCOL[api]
  if (said?.[1] === api && said[3] === mine.sum) return undefined
  const { library, lacks, again } = NAMES[api]
  const older = said?.[1] !== api || Number(said[2]) <= mine.made
  return older
    ? `the program is older than the page: its ${library} library does not match, so it gets no ${lacks}. Link the program again (${again})`
    : `the page is older than the program: its ${library} decoder does not match, so the program gets no ${lacks}. Update the page (npm i orivon-sdk@latest, then npx orivon-sdk build) and reload`
}
