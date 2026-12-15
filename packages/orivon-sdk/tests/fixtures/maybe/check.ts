// A page that does not import `orivon`: the global is `undefined` in any other browser, so the types say so in each of its spellings, and a call needs a check first.
import { isOrivon } from 'orivon-sdk'

export const inOrivon: boolean = isOrivon()
export const bare: undefined extends typeof orivon ? true : false = true
export const onWindow: undefined extends typeof window.orivon ? true : false = true
export const onGlobal: undefined extends typeof globalThis.orivon ? true : false = true
export const version: number | undefined = orivon?.version
// @ts-expect-error orivon is possibly undefined
export const page = (): Promise<Response> => orivon.fetch('docs.orivonstack.eth')
