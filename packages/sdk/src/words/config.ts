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
export const configObject = (key: string, got: unknown): string => `${key} must be an object, got ${shown(got)}`
export const configFilePath = (key: string, got: unknown, why: string): string => `${key} must be the path of a file inside the project, ${why}, got ${shown(got)}`
export const configOutputInOut = (output: string, out: string): string => `build.output ${shown(output)} is the out folder ${shown(out)} or inside it: set it to the folder your build command writes, which must lie outside out`
export const configOutInOutput = (out: string, output: string): string => `out ${shown(out)} is inside build.output ${shown(output)}: the copy of the output would be copied into itself, so set out to a folder beside the output`
export const configOutputNodeModules = (output: string): string => `build.output ${shown(output)} is node_modules or inside it, which a package manager owns: set it to the folder your build command writes`
export const configDevUrl = (got: unknown): string => `dev.url must be an http:// address on this computer (localhost, 127.0.0.1 or [::1]), such as http://localhost:5173, with no user name or password, got ${shown(got)}`
export const configDevPort = (got: unknown): string => `dev.port must be a whole number from 1024 to 65535, got ${shown(got)}`
export const configDevPortClash = (port: number): string => `dev.port is the port orivon-sdk dev serves the site on, so it cannot be the dev server's own, ${String(port)} (the port of dev.url): set dev.port to another from 1024 to 65535, or leave it out`
export const configSiteWithBuild = (out: string): string => `site and build are both set, and each says where the site folder is (with build it is ${out}/site): remove site to keep build, or remove build to keep site`
export const configGateAddress = (got: unknown): string => `gate.address must be a .eth name, ipfs://<name> or ipns://<name>, with nothing after the name, since the visitor page hands it to Orivon: got ${shown(got)}`
export const configGateMount = (got: unknown): string => `gate.mount must be the path the site is served under on an ordinary host: it starts with "/" and holds no "?" or "#", such as "/repo", got ${shown(got)}`
export const configGateUnchecked = (reason: string): string => `gate.address and gate.mount cannot be checked, since the visitor page's script could not be read from @orivon/site: ${reason}`
