// What a project that installed orivon-sdk and imports from it sees, with no setting of its own.
import { getOrivon, isOrivon } from 'orivon-sdk'

export const inOrivon: boolean = isOrivon()
export const version: number | undefined = window.orivon?.version
export const same: boolean = getOrivon() === (window.orivon ?? null)
