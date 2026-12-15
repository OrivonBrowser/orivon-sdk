// A Web3site that imports `orivon` as the Orivon functions page writes it: it is the contracts' `Orivon`, so a call needs no check first.
import type { Orivon } from '@orivon/contracts'
import { orivon } from 'orivon-sdk'

export const page = (): Promise<Response> => orivon.fetch('docs.orivonstack.eth')
export const version: 0 = orivon.version
export const sameObject: Orivon['site'] = orivon.site
// Exactly `Orivon`: each type is assignable to the other, and neither has `undefined` in it.
export const exact: [typeof orivon] extends [Orivon] ? ([Orivon] extends [typeof orivon] ? true : false) : false = true
export const never: undefined extends typeof orivon ? false : true = true
