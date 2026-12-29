export interface GlobalsTarget { process?: unknown }
export const NODE_IDENTITY: object
export const VIRTUAL_ROOT: string
export const VIRTUAL_TMPDIR: string
export function installGlobals (options: { root: string, tmpdir: string, node: object }, target?: GlobalsTarget): void
