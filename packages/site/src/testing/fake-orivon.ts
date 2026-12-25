// A fake `window.orivon` for a site's unit tests: the object the browser gives a page, in the state the test picks, with
// grants it can change, links it can send, and `use` answered by the integration package's fake.
import type { CapabilityKind, CapabilityRequest, Grant, Manifest, Orivon, OrivonApp, OrivonErrorCode } from 'orivon-contracts'
import { LIMITS } from 'orivon-contracts'
import { createFakeUse } from 'orivon-integration/test-host'
import type { FakeUseOptions, HandleCall, Registry, UseRequest } from 'orivon-integration/test-host'
import { createOfficialRegistry } from 'orivon-standards'
import type { SiteState } from 'orivon-site'

/** A grant the test wants held: only the capability is needed, the rest is filled in. */
export type GrantSeed = Partial<Omit<Grant, 'capability'>> & { readonly capability: CapabilityKind }

export interface FakeOrivonOptions extends FakeUseOptions {
  /** Which of the four things a page can be to the browser. `registered` by default. */
  readonly state?: SiteState
  /** What `app.manifest()` resolves with when registered: a small valid manifest by default. */
  readonly manifest?: Manifest
  /** The grants the site holds to begin with. */
  readonly grants?: readonly GrantSeed[]
  /** How the person answers `app.requestGrant`: `accept` by default, `decline`, or a function of the request (which may throw to fail the call). */
  readonly answerRequests?: 'accept' | 'decline' | ((request: CapabilityRequest) => boolean | Promise<boolean>)
  /** The standards `use` knows; the official ones by default. */
  readonly registry?: Registry
}

export interface FakeOrivon {
  readonly state: SiteState
  /** `window.orivon` as that state has it: undefined for `absent`. */
  readonly orivon: Orivon | undefined
  /** Puts `orivon` where the page reads it (`globalThis.orivon`), or takes it away for `absent`. The function it returns puts back what was there. */
  install(): () => void
  /** The grants the site holds now. */
  readonly grants: readonly Grant[]
  /** Replaces them, as a change in Settings does; the page learns it on its next read. */
  setGrants(seeds: readonly GrantSeed[]): void
  /** A link the person sent to this site. Queued until a listener registers, then given to all of them, as the browser does; a site that is not `registered` is sent none. */
  open(url: string): void
  /** The `app.*` methods the page called, in order. */
  readonly appCalls: readonly string[]
  /** How many listeners the page has registered for links right now, and how many times it has registered one. */
  readonly openUrlListeners: number
  readonly openUrlRegistrations: number
  /** What `use` was asked for and which functions were called on the handles, as the integration package's fake records them. */
  readonly uses: readonly UseRequest[]
  readonly handleCalls: readonly HandleCall[]
}

const ORIGIN = 'https://site.example'
/** The browser holds this many links for a page that is not listening yet. */
const HELD_LINKS = 16
const FAIL_CLOSED = 'orivon: refused -- this surface has no caller-attribution filter'

const MANIFEST: Manifest = { orivonApiVersion: 0, id: 'com.example.site', name: 'Site', version: '0.0.0', entry: 'index.html', capabilities: {} }

/** The error a rejected call gives a page: a real `Error` with a `code`, as the browser builds it. */
const refusal = (code: OrivonErrorCode, message: string): Error => Object.assign(new Error(message), { name: 'OrivonError', code })

/** What the fail-closed surface rejects with: a plain object, never an `Error`. */
const denial = (): { name: string, message: string, code: OrivonErrorCode } => ({ name: 'OrivonError', message: FAIL_CLOSED, code: 'denied' })

/** A namespace the fake does not model: every member is a function, and calling it fails. A page that checks `typeof orivon.fs.open === 'function'` is told yes. */
function namespace (path: string, fail: (what: string) => unknown): Record<string, () => Promise<never>> {
  return new Proxy({}, {
    get: (_target, name) => typeof name === 'string' ? async (): Promise<never> => { throw fail(`${path}.${name}`) } : undefined
  })
}

export function createFakeOrivon (options: FakeOrivonOptions = {}): FakeOrivon {
  const state = options.state ?? 'registered'
  const fakeUse = createFakeUse(options.registry ?? createOfficialRegistry(), options)
  const appCalls: string[] = []
  const listeners = new Set<(url: string) => void>()
  const held: string[] = []
  let registrations = 0

  const grantOf = (seed: GrantSeed, index: number): Grant => ({
    id: seed.id ?? `grant-${String(index + 1)}`,
    origin: seed.origin ?? ORIGIN,
    capability: seed.capability,
    patterns: seed.patterns ?? [],
    grantedAt: seed.grantedAt ?? 0
  })
  let heldGrants: Grant[] = (options.grants ?? []).map(grantOf)

  const seen = (call: string): void => { appCalls.push(call) }
  const refused = state === 'refused'
  const fail = (what: string): unknown => (refused ? denial() : refusal('unavailable', `${what} is not modelled by the fake`))

  /** Whether the site holds a grant of `capability` now: a site the browser does not know holds none. */
  const holds = (capability: CapabilityKind): boolean => state !== 'unregistered' && heldGrants.some((grant) => grant.capability === capability)
  /** What a member behind a grant rejects with: `denied` without the grant, as the browser answers, and `unavailable` with it, since the fake has nothing to give. */
  const behindGrant = (capability: CapabilityKind, what: string): unknown => {
    if (refused) return denial()
    return holds(capability) ? refusal('unavailable', `${what} is not modelled by the fake`) : refusal('denied', `${capability} is not granted to this origin`)
  }

  /** The person's answer to a request; an accepted one is held from then on. */
  async function answer (request: CapabilityRequest): Promise<boolean> {
    const decide = options.answerRequests ?? 'accept'
    const yes = typeof decide === 'function' ? await decide(request) : decide === 'accept'
    if (yes && !heldGrants.some((grant) => grant.capability === request.capability)) {
      const seed: GrantSeed = { capability: request.capability as CapabilityKind, grantedAt: Date.now(), ...(request.patterns === undefined ? {} : { patterns: request.patterns }) }
      heldGrants = [...heldGrants, grantOf(seed, heldGrants.length)]
    }
    return yes
  }

  const app = Object.freeze({
    undeclaredResources: LIMITS.undeclaredResources,
    manifest: async (): Promise<Manifest> => {
      seen('app.manifest')
      if (refused) throw denial()
      if (state === 'unregistered') throw refusal('internal', 'no manifest registered for this origin')
      return options.manifest ?? MANIFEST
    },
    grants: async (): Promise<readonly Grant[]> => {
      seen('app.grants')
      if (refused) throw denial()
      return state === 'unregistered' ? [] : [...heldGrants]
    },
    requestGrant: async (request: CapabilityRequest): Promise<boolean> => {
      seen('app.requestGrant')
      if (refused) throw denial()
      return state === 'unregistered' ? false : await answer(request)
    },
    onOpenUrl: (listener: (url: string) => void): (() => void) => {
      registrations += 1
      seen('app.onOpenUrl')
      if (refused) throw denial()
      listeners.add(listener)
      for (const url of held.splice(0)) for (const each of [...listeners]) each(url)
      return () => { listeners.delete(listener) }
    },
    requestSchemeHandler: async (): Promise<boolean> => {
      if (refused) throw denial()
      return false
    },
    isSchemeHandler: async (): Promise<boolean> => {
      if (refused) throw denial()
      return false
    },
    clientId: async (): Promise<string> => {
      throw behindGrant('install.id', 'app.clientId')
    },
    setProgress: async (value: number | 'busy' | null): Promise<void> => {
      if (refused) throw denial()
      if (value !== null && value !== 'busy' && !(typeof value === 'number' && value >= 0 && value <= 1)) throw refusal('invalid', 'setProgress takes a number from 0 to 1, "busy" or null')
    },
    openDevTools: async (): Promise<boolean> => {
      if (refused) throw denial()
      return false
    }
  } satisfies OrivonApp)

  const read: Orivon['fetch'] = async () => { throw behindGrant('fetch', 'orivon.fetch') }

  /** `install` asks for no grant, and a fake that shows no sheet adds nothing: it answers as the browser does when it shows none. */
  const integrations: Orivon['integrations'] = {
    installed: async () => { throw behindGrant('integrations.list', 'orivon.integrations.installed') },
    install: async () => {
      if (refused) throw denial()
      return 'refused'
    }
  }

  const orivon = state === 'absent'
    ? undefined
    : {
        version: 0,
        app,
        site: app,
        fs: namespace('orivon.fs', fail),
        id: namespace('orivon.id', fail),
        net: namespace('orivon.net', fail),
        secrets: namespace('orivon.secrets', fail),
        trust: namespace('orivon.trust', fail),
        web: namespace('orivon.web', fail),
        use: refused ? async () => { throw denial() } : fakeUse.use,
        pay: async () => { throw fail('orivon.pay') },
        fetch: read,
        integrations
      } as unknown as Orivon

  return {
    state,
    orivon,
    install () {
      const had = Object.getOwnPropertyDescriptor(globalThis, 'orivon')
      const target = globalThis as { orivon?: unknown }
      if (orivon === undefined) delete target.orivon
      else Object.defineProperty(globalThis, 'orivon', { value: orivon, configurable: true, writable: true, enumerable: true })
      return () => {
        if (had === undefined) delete target.orivon
        else Object.defineProperty(globalThis, 'orivon', had)
      }
    },
    get grants () { return [...heldGrants] },
    setGrants (seeds) { heldGrants = seeds.map(grantOf) },
    open (url) {
      if (state !== 'registered') return
      if (listeners.size === 0) {
        held.push(url)
        while (held.length > HELD_LINKS) held.shift()
        return
      }
      for (const listener of [...listeners]) listener(url)
    },
    appCalls,
    get openUrlListeners () { return listeners.size },
    get openUrlRegistrations () { return registrations },
    uses: fakeUse.uses,
    handleCalls: fakeUse.calls
  }
}
