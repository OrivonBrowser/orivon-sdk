// What `listing.git` may be: the address a provider reads the source from and the `reproduce` line clones.

export interface GitAddress {
  /** `https` can be cloned by anyone; `ssh` (a `ssh://` URL or `user@host:path`) only by someone the host knows. */
  kind: 'https' | 'ssh'
  /** The host, lower-case. */
  host: string
}

const SCP_LIKE = /^(?:[^@/\s:]+@)?([^@/\s:]+):(?!\/\/)\S+$/
const SSH_URL = /^(?:git\+)?ssh:\/\//i
const HTTPS_URL = /^https:\/\//i

function urlOf (text: string): URL | undefined {
  try {
    return new URL(text)
  } catch {
    return undefined
  }
}

/** The address `git` names, or undefined when it is none: a repository on a host, by https or by ssh, in no other form and with no password in it. */
export function parseGit (git: string): GitAddress | undefined {
  if (git === '' || /[\s\u0000-\u001f\u007f]/.test(git)) return undefined
  const https = HTTPS_URL.test(git)
  if (https || SSH_URL.test(git)) {
    const url = urlOf(git)
    if (url === undefined || url.hostname === '' || url.pathname.length < 2 || url.password !== '') return undefined
    return { kind: https ? 'https' : 'ssh', host: url.hostname.toLowerCase() }
  }
  const scp = SCP_LIKE.exec(git)
  const host = scp?.[1]
  return host !== undefined && (git.includes('@') || host.includes('.')) ? { kind: 'ssh', host: host.toLowerCase() } : undefined
}

/** The name the templates give the repository address until the developer writes their own. */
export const PLACEHOLDER_REPOSITORY = 'replace-with-your-repository'
export const PLACEHOLDER_DOMAINS = ['example.com', 'example.net', 'example.org']
export const PLACEHOLDER_TOP_LEVEL = ['example', 'invalid', 'test']

/** Whether `host` names no real one (`example.com`, `example.net`, `example.org`, `.example`, `.invalid`, `.test`, and any host under them). */
export function isPlaceholderHost (host: string): boolean {
  const lower = host.toLowerCase()
  return [...PLACEHOLDER_DOMAINS, ...PLACEHOLDER_TOP_LEVEL].some((name) => lower === name || lower.endsWith(`.${name}`))
}

/** Whether the address is the template's own or is on a host that names no real one. */
export function isPlaceholderGit (git: string): boolean {
  if (git.includes(PLACEHOLDER_REPOSITORY)) return true
  const host = parseGit(git)?.host
  return host !== undefined && isPlaceholderHost(host)
}
