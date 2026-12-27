// What `release ipns` prints.
import { shown } from './shared.ts'

export const releaseTarget = (given: string | undefined): string =>
  given === undefined ? 'release needs what to release to: orivon-sdk release ipns' : `release has no target ${shown(given)}: the one there is is ipns, as in orivon-sdk release ipns`
export const releaseKeyMissing = (name: string, path: string): string =>
  `names the IPNS name ${name}, and this computer holds no key for it: looked for ${path}. Copy that file, and the .json beside it, from the computer that made the release. No new key is made, since the address of your site would change`
export const releaseKeyDamaged = (name: string, path: string): string =>
  `names the IPNS name ${name}, and ${path} is not the key of that name: copy the file again from the computer that made it`
export const releaseKeyFailed = (why: string): string => `the IPNS key could not be read or written: ${why}`
export const releaseNoState = (path: string, sequence: number): string =>
  `${path} does not say which record was last, so this record takes the sequence ${String(sequence)}, the time in seconds, which is above any count of releases`
export const releaseTooLarge = (most: string): string => `is larger than a package may hold, ${most}`
export const releaseKeyCreated = 'IPNS Key created'
export const releaseKeyFound = 'IPNS Key found'
export const releaseAdded = (cid: string, name: string): string => `CID ${cid} added to ipns://${name}`
export const releasePackage = (path: string): string => `Package path: ${path}`
export const LAUNCH_LINE = 'Open https://launch.orivon.eth.limo to host your package and domain for free!'
