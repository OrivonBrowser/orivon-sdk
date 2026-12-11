// A Web3site: a project that installed orivon-sdk calls the global `orivon` as the Orivon functions page does, with no check first.
import { isOrivon } from 'orivon-sdk'

export const inOrivon: boolean = isOrivon()
export const page = (): Promise<Response> => orivon.fetch('docs.orivonstack.eth')
// The three spellings of the global are one type, with no `undefined` in it.
export const always: undefined extends typeof orivon ? false : true = true
export const onWindow: typeof orivon = window.orivon
export const onGlobal: typeof orivon = globalThis.orivon
