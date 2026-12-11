// A fake browser for one integration: the `window.orivonIntegration` the browser stands in the host document of a page, holding the
// rules the browser holds the page to, so a mistake that would fail the install fails the test.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { format } from 'node:util'
import type { CallRow, Integration, IntegrationCallContext, IntegrationImplementation, OrivonAgentHost, OrivonIntegrationHost, TunnelOpener } from '@orivon/contracts'
import { createOfficialRegistry, parseStandardCode } from '@orivon/standards'
import type { StandardModule } from '@orivon/standards'
import compatTable from '@orivon/standards/compat' with { type: 'json' }
import { createFakeUse } from './fake-use.ts'
import { ownMembers } from './host-members.ts'
import type { Condition } from './host-members.ts'
import { siteStandards } from './site-standards.ts'
import type { FakeUseOptions, HandleCall, Registry, UseRequest } from './fake-use.ts'

/** The most functions one `provide` may name, as the browser allows. */
const MAX_FUNCTIONS = 64
const DEFAULT_DEADLINE_MS = 10_000

export interface TestHostOptions extends FakeUseOptions {
  /** The site's `/.well-known/orivon.json`: only its `integrations` are read. */
  readonly manifest: { readonly integrations?: readonly Integration[] }
  /** The `id` of the entry under test. */
  readonly entryId: string
  /** Present as `host.net` when given; the browser hands it only to a type that reaches the network. */
  readonly net?: NonNullable<OrivonIntegrationHost['net']>
  /** Present as `host.router` when given; the browser hands it where it hands `net`. */
  readonly router?: NonNullable<OrivonIntegrationHost['router']>
  /** The site folder. The module of each `standard` entry of the manifest is read from it and held, as the browser holds it once it has installed them, so a code the site defines needs no `modules`. A module the browser refuses throws. */
  readonly siteDir?: string
  /** Standards from outside the project, which the browser holds once it has installed them; one of a code the project defines itself replaces it. */
  readonly modules?: readonly StandardModule[]
  /** Also write the captured log lines to the real console. */
  readonly debug?: boolean
  /**
   * The https origin the page is served at, which the page reads as `window.location`. The default is a folder loaded for testing, as a
   * developer's own project runs, so the log carries the message of an error a function threw; give a site's origin (`https://acme.org`)
   * to see the lines an installed integration writes, which name what was thrown and no more.
   */
  readonly origin?: string
}

export interface LogLine {
  readonly level: 'warn' | 'error'
  readonly text: string
}

export interface ProgressLine {
  readonly detail: string
  readonly fraction?: number
}

export interface ContextOptions {
  /** How long the call has; the default is ten seconds. */
  readonly deadlineMs?: number
  /** The clock the deadline counts from; the default is now. */
  readonly now?: number
  /** Fires when the call is no longer wanted; the default is the host's own, which `close` fires. */
  readonly signal?: AbortSignal
  /** What the caller asked of the answer's proof; a call that asked nothing carries none. */
  readonly proof?: 'with' | 'only'
  /** The "Load sites from" row a protocol's call serves. */
  readonly row?: CallRow
  /** The opaque stamp of the space the call serves, and the opaque id of its site, as the test chooses them. */
  readonly partition?: string
  readonly siteId?: string
}

export interface ProofLine {
  readonly block?: number
}

export interface TestHost {
  /** What the page sees as `window.orivonIntegration`. */
  readonly host: OrivonIntegrationHost
  /** The entry under test, as the manifest declares it. */
  readonly entry: Integration
  /** The codes the entry provides, which the browser derives from its type and `codes`: the ones it is tested for at install. */
  readonly provides: readonly string[]
  /** The standards the host knows: the official ones and the `modules` given. */
  readonly registry: Registry
  /** The implementations the page provided, by code, as the browser froze them. */
  readonly provided: Readonly<Record<string, IntegrationImplementation>>
  /** The functions the integration called on handles it asked for. */
  readonly calls: HandleCall[]
  /** What the integration asked `use` for. */
  readonly uses: UseRequest[]
  /** The `console.warn` and `console.error` lines written while the host is live: what the browser relays to a report. */
  readonly logs: LogLine[]
  /** The lines the integration gave `progress` in the contexts of this host. */
  readonly progress: ProgressLine[]
  /** The proofs the integration gave `prove` in the contexts of this host, a call that ended or a block that is no whole number left out. */
  readonly proofs: ProofLine[]
  /** The reports the integration holds under each id it gave `condition`. */
  readonly conditions: Readonly<Record<string, Condition>>
  /** Tells every `onForget` handler of the page that the browser retired these spaces and sites, as the browser does, and waits for them. */
  forget (partitions: readonly string[], cleared: boolean, siteIds: readonly string[]): Promise<void>
  /** The plans an AI agent declared. */
  readonly plans: Parameters<OrivonAgentHost['plan']>[0][]
  /** The opener a tunnel registered; undefined until it does. */
  readonly opener: TunnelOpener | undefined
  /** The context the browser hands a function: depth 1, a deadline, a signal, `use`, `progress`, `prove`, and what the options give. */
  context(options?: ContextOptions): IntegrationCallContext
  /** Restores the console and the globals, and fires the signal of every context. */
  close(): void
}

const refusal = (code: string, message: string): Error => Object.assign(new Error(message), { name: 'OrivonError', code })

/** The codes an entry provides, which the browser derives from its type and `codes`. */
function providedBy (entry: Integration): readonly string[] {
  switch (entry.type) {
    case 'network-node': case 'crypto': return entry.codes
    case 'name-resolution': return entry.codes ?? ['NAMES_0_1']
    case 'web3-score': return ['WEB3_SCORE_0_1']
    case 'account': return ['ACCOUNT_0_1']
    case 'payment': return ['FACILITATOR_0_1']
    case 'protocol': return ['PROTOCOL_0_1']
    case 'data-gathering': return entry.endpoint === undefined && (entry.entry !== undefined || entry.module !== undefined) && entry.hosting !== 'data' ? ['DATA_GATHERING_0_1'] : []
    default: return []
  }
}

const restorers = new WeakMap<object, () => void>()
const origins = new WeakMap<object, URL>()

/**
 * The origin of a host made of the rule the sync read out of the newest Orivon (`unpackedHostRule`): the name every folder lies under, and a
 * label of the shape it writes, a name, a hyphen and eight hexadecimal digits. Undefined for a table that has not the rule.
 */
function folderOrigin (): string | undefined {
  const rule = (compatTable as { entries: { unpackedHostRule?: { protocol: string, host: string } }[] }).entries.at(-1)?.unpackedHostRule
  return rule === undefined ? undefined : `${rule.protocol}//integration-00000000.${rule.host}`
}

/** What a page of `host` reads as `window.location`: the origin it is served at, which `createTestHost` was given or made. */
export function locationOf (host: object): URL | undefined {
  return origins.get(host)
}

/** Stands `host` as `window.orivonIntegration` and `globalThis.orivonIntegration` until the host is closed. Used by `loadEntry`. */
export function installHost (host: OrivonIntegrationHost): void {
  if (restorers.has(host)) return
  const scope = globalThis as unknown as Record<string, unknown>
  const before = ['window', 'orivonIntegration'].map((name) => [name, name in scope, scope[name]] as const)
  scope['window'] = { orivonIntegration: host, location: locationOf(host) }
  scope['orivonIntegration'] = host
  restorers.set(host, () => {
    for (const [name, had, value] of before) {
      if (had) scope[name] = value
      else delete scope[name]
    }
  })
}

/** The modules the manifest's own `standard` entries ship, read from `siteDir`; none without it. */
function ownStandards (siteDir: string | undefined, entries: readonly Integration[]): readonly StandardModule[] {
  if (siteDir === undefined) return []
  const root = resolve(siteDir)
  const found = siteStandards(entries, (path) => {
    try {
      return readFileSync(resolve(root, decodeURI(path)))
    } catch {
      return undefined
    }
  })
  const [refused] = found.refusals
  if (refused !== undefined) throw new Error(refused.refusal)
  return found.modules
}

function locationFrom (origin: string): URL {
  try {
    return new URL(`${origin.replace(/\/+$/, '')}/`)
  } catch {
    throw new Error(`origin "${origin}" is not an address: give the origin a page is served at, such as https://acme.org`)
  }
}

/** A fake browser for the entry `entryId` of `manifest`. Call `close()` when the test is over. */
export function createTestHost (options: TestHostOptions): TestHost {
  const { entryId, manifest } = options
  const entries = manifest.integrations ?? []
  const entry = entries.find((candidate) => candidate.id === entryId)
  if (entry === undefined) throw new Error(`entryId "${entryId}" is not in the manifest, which lists: ${entries.map((candidate) => candidate.id).join(', ') || 'no integrations'}`)
  const provides = providedBy(entry)

  const registry = createOfficialRegistry()
  const given = options.modules ?? []
  for (const module of [...ownStandards(options.siteDir, entries).filter((own) => !given.some((other) => other.code === own.code)), ...given]) {
    const installed = registry.install(module)
    if (!installed.ok) throw new Error(`the standard ${module.code} is not a valid module: ${installed.errors.join('; ')}`)
  }
  const origin = options.origin ?? folderOrigin()
  const location = origin === undefined ? undefined : locationFrom(origin)
  const fake = createFakeUse(registry, options)
  const provided: Record<string, IntegrationImplementation> = {}
  const logs: LogLine[] = []
  const progress: ProgressLine[] = []
  const proofs: ProofLine[] = []
  const own = ownMembers(entry)
  const plans: TestHost['plans'] = []
  const leaving = new AbortController()
  let opener: TunnelOpener | undefined

  /** The functions of `code` the page answers: its groups bar those the browser answers itself. */
  const answeredBy = (code: string): readonly string[] =>
    registry.functionsFor(code, registry.groupsFor(code).filter((group) => !registry.isCoreAnswered(code, group)))

  const provide = (code: string, implementation: IntegrationImplementation): void => {
    if (typeof code !== 'string') throw refusal('invalid', 'provide takes a standard code')
    if (typeof implementation !== 'object' || implementation === null || Array.isArray(implementation)) throw refusal('invalid', 'provide takes an object of functions')
    const names = Object.keys(implementation)
    for (const name of names) if (typeof implementation[name] !== 'function') throw refusal('invalid', `${name} is not a function`)
    if (parseStandardCode(code) === null) throw refusal('invalid', 'provide takes a standard code')
    if (names.length === 0 || names.length > MAX_FUNCTIONS) throw refusal('invalid', `provide takes between one and ${MAX_FUNCTIONS} functions`)
    if (!provides.includes(code)) throw refusal('invalid', `${code} is not a code this integration provides`)
    const defined = answeredBy(code)
    if (registry.lookup(code) === null) throw refusal('invalid', `${code} has no standard here: a code the site defines needs its module: set createTestHost's siteDir, or give it in modules`)
    if (defined.length === 0) throw refusal('invalid', `${code} is not a code this integration provides`)
    const unknown = names.find((name) => !defined.includes(name))
    if (unknown !== undefined) throw refusal('invalid', `${unknown} is not a function this integration provides for ${code}`)
    const lacking = defined.find((name) => !names.includes(name))
    if (lacking !== undefined) throw refusal('invalid', `${lacking} is a function of ${code} that the implementation lacks`)
    if (Object.hasOwn(provided, code)) throw refusal('invalid', `${code} was provided already`)
    provided[code] = Object.freeze({ ...implementation })
  }

  const agent: OrivonAgentHost | undefined = entry.type === 'ai-agent'
    ? { plan: async (steps) => { plans.push(steps) }, mode: async () => 'manual' }
    : undefined
  const provideTunnel = entry.type === 'tunnel'
    ? (open: TunnelOpener): void => {
        if (typeof open !== 'function') throw refusal('invalid', 'provideTunnel takes a function')
        if (opener !== undefined) throw refusal('invalid', 'provideTunnel was called already')
        opener = open
      }
    : undefined

  const host: OrivonIntegrationHost = Object.freeze({
    version: 0,
    provide,
    use: fake.use,
    ...own.members,
    ...(options.net === undefined ? {} : { net: options.net }),
    ...(options.router === undefined ? {} : { router: options.router }),
    ...(provideTunnel === undefined ? {} : { provideTunnel }),
    ...(agent === undefined ? {} : { agent })
  })
  if (location !== undefined) origins.set(host, location)

  const previous = { warn: console.warn, error: console.error }
  const capture = (level: LogLine['level']) => (...parts: unknown[]): void => {
    logs.push({ level, text: format(...parts) })
    if (options.debug === true) previous[level](...parts)
  }
  const patched = { warn: capture('warn'), error: capture('error') }
  console.warn = patched.warn
  console.error = patched.error

  return {
    host,
    entry,
    provides,
    registry,
    provided,
    calls: fake.calls,
    uses: fake.uses,
    logs,
    progress,
    proofs,
    conditions: own.conditions,
    forget: own.forget,
    plans,
    get opener () { return opener },
    context (given = {}) {
      const deadlineMs = given.deadlineMs ?? DEFAULT_DEADLINE_MS
      const signal = given.signal ?? leaving.signal
      const { proof, row, partition, siteId } = given
      return Object.freeze({
        depth: 1,
        deadlineAt: (given.now ?? Date.now()) + deadlineMs,
        signal,
        use: fake.use,
        progress: (detail: string, fraction?: number): void => {
          if (typeof detail === 'string') progress.push(typeof fraction === 'number' ? { detail, fraction } : { detail })
        },
        prove: (block?: number): void => {
          if (signal.aborted || (block !== undefined && !(Number.isSafeInteger(block) && block >= 0))) return
          proofs.push(block === undefined ? {} : { block })
        },
        ...(proof === undefined ? {} : { proof }),
        ...(row === undefined ? {} : { row }),
        ...(partition === undefined ? {} : { partition }),
        ...(siteId === undefined ? {} : { siteId })
      })
    },
    close () {
      if (console.warn === patched.warn) console.warn = previous.warn
      if (console.error === patched.error) console.error = previous.error
      restorers.get(host)?.()
      restorers.delete(host)
      leaving.abort()
    }
  }
}
