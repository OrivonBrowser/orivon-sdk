// The project file, `orivon-sdk.json`: what is wrong with it, key by key.
import { shown } from './shared.ts'

export const CONFIG_FILE = 'orivon-sdk.json'
export const configMissing = (): string => `is missing. orivon-sdk init writes one; by hand it is {"sdk": 1}`
export const configUnreadable = (reason: string): string => `cannot be read: ${reason}; --config takes the path of ${CONFIG_FILE}, or of the folder that holds it`
export const configSyntax = (line: number, column: number, reason: string): string => `is not valid JSON, at line ${String(line)} column ${String(column)}: ${reason}`
export const configNotObject = (got: unknown): string => `must be a JSON object, got ${shown(got)}`
export const configSdk = (got: unknown): string => `sdk must be 1, got ${shown(got)}`
export const configFolder = (key: string, got: unknown, why: string): string => `${key} must be a folder name inside the project, ${why}, got ${shown(got)}`
export const configText = (path: string, got: unknown): string => `${path} must be a non-empty string, got ${shown(got)}`
export const configExtraKey = (path: string, key: string): string => `${path.length === 0 ? '' : `${path}: `}has an unrecognised field: ${shown(key)}`
export const configListing = (got: unknown): string => `listing must be an object, got ${shown(got)}`
export const configGit = (got: unknown): string => `listing.git must be the https:// address of a repository, such as https://github.com/acme/names.git (an ssh address only warns), with no spaces and no password, got ${shown(got)}`
export const configScreenshots = (got: unknown): string => `listing.screenshots must be an array of non-empty strings, got ${shown(got)}`
export const configOrivon = (wanted: string, known: readonly string[]): string => `orivon names ${shown(wanted)}, which this SDK holds no compatibility entry for; known: ${known.join(', ')}`
