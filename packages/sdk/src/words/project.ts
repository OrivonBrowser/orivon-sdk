// `orivon.json`, the project file: what it is refused for, key by key, what the SDK says of a project that names no site,
// and the warning of a manifest whose capabilities leave out a use the source makes.
import { shown } from './shared.ts'

export const PROJECT_FILE = 'orivon.json'
export const NOT_UTF8 = 'it is not UTF-8 text'
export const projectMissing = 'is missing: --config takes the folder that holds orivon.json, or the path of that file'
export const projectPathNamed = 'is not orivon.json: --config takes the folder that holds orivon.json, or the path of that file'
export const projectUnreadable = (reason: string): string => `cannot be read: ${reason}; --config takes the folder that holds ${PROJECT_FILE}, or the path of that file`
export const projectSyntax = (line: number, column: number, reason: string): string => `is not valid JSON, at line ${String(line)} column ${String(column)}: ${reason}`
export const projectNotObject = (got: unknown): string => `must be a JSON object, got ${shown(got)}`
export const projectAssets = 'has assets, which orivon-sdk hash writes from the files of the site: remove assets from orivon.json'
export const projectFolder = (key: string, got: unknown, why: string): string => `${key} must be a folder name inside the project, ${why}, got ${shown(got)}`
export const projectStateFolder = (key: string, got: unknown): string => `${key} ${shown(got)} is .orivon or inside it, the folder orivon-sdk keeps its working files in: name another folder`
export const projectPath = (key: string, got: unknown): string => `${key} must be a path from the folder that holds orivon.json, not an absolute one, got ${shown(got)}`
export const projectPaths = (key: string, got: unknown): string => `${key} must be an array of paths from the folder that holds orivon.json, none of them absolute, got ${shown(got)}`
export const projectElectronPage = (got: unknown): string => `electron.page must be the path of a built page from the folder that holds orivon.json, or an array of them with the tab first, got ${shown(got)}`
export const projectText = (path: string, got: unknown): string => `${path} must be a non-empty string, got ${shown(got)}`
export const projectBoolean = (key: string, got: unknown): string => `${key} must be true or false, got ${shown(got)}`
export const projectExtraKey = (path: string, key: string, near?: string): string => `${path.length === 0 ? '' : `${path}: `}has an unrecognised field: ${shown(key)}${near === undefined ? '' : ` (did you mean ${shown(near)}?)`}`
export const projectFramework = (got: unknown, known: readonly string[], near: string | undefined): string => `framework must be one of ${known.join(', ')}, got ${shown(got)}${near === undefined ? '' : ` (did you mean ${shown(near)}?)`}`
export const projectObject = (key: string, got: unknown): string => `${key} must be an object, got ${shown(got)}`
export const projectGit = (got: unknown): string => `listing.git must be the https:// address of a repository, such as https://github.com/acme/names.git (an ssh address only warns), with no spaces and no password, got ${shown(got)}`
export const projectStringList = (key: string, got: unknown): string => `${key} must be an array of non-empty strings, got ${shown(got)}`
export const projectOrivon = (wanted: string, known: readonly string[]): string => `orivon names ${shown(wanted)}, which this SDK holds no compatibility entry for; known: ${known.join(', ')}`
export const projectOutputInOut = (output: string, out: string): string => `build.output ${shown(output)} is inside the out folder ${shown(out)}: set it to the folder your build command writes, which must be out itself or lie outside it`
export const projectOutInOutput = (out: string, output: string): string => `out ${shown(out)} is inside build.output ${shown(output)}: the built site would be written into the folder it is built from, so set out to a folder beside the output`
export const projectOutputNodeModules = (output: string): string => `build.output ${shown(output)} is node_modules or inside it, which a package manager owns: set it to the folder your build command writes`
export const projectStartUrl = (got: unknown): string => `start.url must be an http:// address on this computer (localhost, 127.0.0.1 or [::1]), such as http://localhost:5173, with no user name or password, got ${shown(got)}`
export const projectPort = (got: unknown): string => `port must be a whole number from 1024 to 65535, got ${shown(got)}`
export const projectPortClash = (port: number): string => `port is where orivon-sdk start serves the site, so it cannot be the port of start.url, ${String(port)}, where your dev server answers: set port to another from 1024 to 65535`
export const projectSiteWithBuild = (out: string): string => `site and build are both set, and each says where the site folder is (with build it is ${out}): remove site to keep build, or remove build to keep site`
export const projectGateAddress = (got: unknown): string => `gate.address must be a .eth name, ipfs://<name> or ipns://<name>, with nothing after the name, since the visitor page hands it to Orivon: got ${shown(got)}`
export const projectGateMount = (got: unknown): string => `gate.mount must be the path the site is served under on an ordinary host: it starts with "/" and holds no "?" or "#", such as "/repo", got ${shown(got)}`
export const projectGateText = (key: string, most: number, got: unknown): string => `${key} must be one line of text, from 1 to ${String(most)} characters, since the visitor page shows it as it is written, got ${shown(got)}`
export const projectGatePicture = (key: string, got: unknown): string => `${key} must be the path of a picture from the folder that holds orivon.json, with no ".." part, ending in .png, .jpg, .jpeg, .webp, .avif, .gif or .svg, got ${shown(got)}`
export const projectGatePictureMissing = (key: string, path: string): string => `${key} names ${shown(path)}, which is no file of the project: put the picture there, or name one that is`
export const projectGatePictureOutside = (key: string, path: string): string => `${key} names ${shown(path)}, a link to a file outside the project, which a build made elsewhere would not find: copy the picture into the project`
export const projectGateUnchecked = (reason: string): string => `gate.address and gate.mount cannot be checked, since the visitor page's script could not be read from orivon-site: ${reason}`

export const projectPackageUnreadable = (reason: string): string => `cannot be read, so the manifest's id, name and version come from orivon.json or the folder's name: ${reason}`
export const projectNoFile = 'is missing, so this folder names no site: orivon-sdk init writes one, and for a site that is files already it is {"site": "<the folder of its pages>"}'
export const projectNoSite = 'names no build and no site: add "build": {"command": ..., "output": ...} for a site a command builds, or "site" for a folder of pages that is the site as it is'
export const projectManifestWithSite = (keys: readonly string[], site: string): string =>
  `writes ${keys.join(', ')} beside site, whose manifest is ${site}/.well-known/orivon.json: a site that is files already keeps its manifest there, so move them into it`

export const composeNotDeclared = (permission: string, value: string | null): string =>
  `uses ${permission}${value === null ? '' : ` ${value}`}, which the capabilities in orivon.json leave out, so the site is refused it: add it there`
export const composeElectronNeedsFiles =
  'needs fs, which the capabilities in orivon.json leave out, and an Electron app that lists files writes them to a private folder before its main file runs, so this one would never start: add "fs": {} there'
export const projectIpns = (value: unknown): string => `ipns must be an IPNS name, k51 and 59 more characters, as orivon-sdk release ipns writes it; got ${shown(value)}`

/** A file whose code nests deeper than its parser's stack reads, which the sentence follows. */
export const nestedTooDeep = 'is nested too deep for its parser to read, as thousands of `else if` or `?:` in one chain are: split the chain, or build from the source it was minified from'
