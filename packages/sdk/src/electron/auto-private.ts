// Whether a file the code reads may be private. Anybody can read a site, so such a file is never packed by itself: the developer
// who means it to be public lists it in `electron.files`. It is judged by its name, by what it holds, and by git: a file git
// ignores is one the developer keeps to their machine, unless the app's own build wrote it.
import { spawnSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'

/** Why a file stays out; the words say each (`electronReadPrivate`). */
export type Why = 'dotfile' | 'key' | 'settings' | 'data' | 'secret' | 'ignored' | 'unpackaged' | 'link' | 'unreadable'

const ENV = /\.env(?:$|\.)|^env\.(?:local|production|prod|development|dev|staging|test|secrets?)(?:\.json)?$/i
const KEY = /\.(?:pem|key|p8|p12|pfx|jks|keystore|kdbx|ppk|asc|gpg|pgp|mobileprovision|provisionprofile)$|^id_(?:rsa|dsa|ecdsa|ed25519)/i
const SETTINGS = /^(?:credentials?|secrets?|client[-_]?secrets?|service[-_]?account|tokens?|auth)(?:[-_.][\w.-]*)?\.(?:json|ya?ml|toml|ini|txt|cfg|conf|properties|xml)$|(?:^local|\.local)\.(?:json|ya?ml|toml|ini|js|cjs|mjs)$|^(?:electron-builder|forge\.config|docker-compose|notarize)[\w.-]*\.(?:json|ya?ml|toml|js|cjs|mjs|ts)$/i
const SECRET_FOLDER = /^(?:secrets?|credentials?)$/i
const DATA = /\.(?:sqlite3?|db|log|bak|swp|old|orig)$|~$/i
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/
/** Tokens by the shape their issuers give them. */
const TOKEN = /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}|sk_live_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9_-]{32,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})/
/** A member named for a secret, in JSON, YAML or a file of settings, with a value that has a digit and no space: a word of a translation has neither. */
const ASSIGNED = /(?:client_?secret|api_?key|private_?key|secret|(?:access|refresh|auth)_?token|token|password|passwd)["']?\s*[:=]\s*["']?(?=[A-Za-z_+/.-]*\d)[A-Za-z0-9_+/.-]{12,}/i
const WRITTEN = /\.(?:json|ya?ml|toml|ini|cfg|conf|properties|txt|xml)$/i
/** A file larger than this is not searched for a secret written in it. */
const SEARCHED_BYTES = 256 * 1024

/** Whether a private key, or a token by its shape, is written in `text`. */
export const holdsToken = (text: string): boolean => PRIVATE_KEY.test(text) || TOKEN.test(text)

/**
 * Why `path`, from the project's folder at `dir`, may be private by its name or by what it holds; undefined where nothing says so.
 * What a `package.json` holds is not judged here: a copy is packed in its place, and that is what is judged.
 */
export function privacyOf (dir: string, path: string): Why | undefined {
  const parts = path.split('/')
  const name = basename(path)
  if (ENV.test(name)) return 'settings'
  if (parts.some((part) => part.startsWith('.') || part === 'node_modules')) return 'dotfile'
  if (KEY.test(name)) return 'key'
  if (SETTINGS.test(name) || parts.slice(0, -1).some((part) => SECRET_FOLDER.test(part))) return 'settings'
  if (DATA.test(name)) return 'data'
  if (name === 'package.json') return undefined
  try {
    if (statSync(join(dir, path)).size > SEARCHED_BYTES) return undefined
    const text = readFileSync(join(dir, path), 'latin1')
    return holdsToken(text) || (WRITTEN.test(name) && ASSIGNED.test(text)) ? 'secret' : undefined
  } catch {
    return 'unreadable'
  }
}

/** What git says of `args` in `dir`, as the names it writes; undefined where git cannot answer. */
function git (dir: string, args: readonly string[], input?: string): string[] | undefined {
  const ran = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...(input === undefined ? {} : { input }) })
  // `check-ignore` ends with 1 where it ignores none.
  return ran.status === 0 || (ran.status === 1 && args[0] === 'check-ignore') ? ran.stdout.split('\0').filter((name) => name !== '') : undefined
}

const ignoredOf = (dir: string, paths: readonly string[]): Set<string> =>
  new Set(paths.length === 0 ? [] : git(dir, ['check-ignore', '-z', '--stdin'], `${paths.join('\0')}\0`) ?? [])

/**
 * The files of `paths` that git ignores and the app's build did not write. `built` are the folders the build writes: one of them
 * counts where git ignores it, or holds nothing of it but dotfiles. None where the project is in no repository.
 */
export function gitIgnored (dir: string, paths: readonly string[], built: readonly string[]): Set<string> {
  const ignored = ignoredOf(dir, paths)
  if (ignored.size === 0) return ignored
  const folders = ignoredOf(dir, built)
  const output = built.filter((folder) => {
    if (folders.has(folder)) return true
    const held = git(dir, ['ls-files', '-z', '--', folder]) ?? []
    return held.length > 0 && held.every((name) => basename(name).startsWith('.'))
  })
  return new Set([...ignored].filter((path) => !output.some((folder) => path.startsWith(`${folder}/`))))
}
