// Compiled by `npm run typecheck` and never run: what a developer's editor says about the module.
import { explain, getOrivon, grants, isOrivon, onOpenUrl, retryOnLimit, siteState } from '../src/index.js'
import type { GrantsSnapshot, SiteState } from '../src/index.js'

// The store has the two functions React's `useSyncExternalStore` takes, and Vue and Svelte read the same two.
export const subscribe: (onStoreChange: () => void) => () => void = grants.subscribe
export const getSnapshot: () => GrantsSnapshot = grants.get

export async function states (): Promise<string> {
  const state: SiteState = await siteState()
  switch (state) {
    case 'absent': return 'no Orivon'
    case 'unregistered': return 'not added'
    case 'registered': return 'added'
    case 'refused': return 'refused'
  }
}

export async function words (): Promise<string> {
  const orivon = getOrivon()
  if (orivon === null) return ''
  // @ts-expect-error the listener takes the link as a string
  onOpenUrl((url: number) => url)
  const found = await retryOnLimit(async (attempt) => attempt + 1, { retries: 2, delayMs: 10 })
  const said = explain(new Error('x'))
  // @ts-expect-error a code the contracts do not define
  const impossible: 'nonsense' = said.code
  void impossible
  return `${String(found)} ${said.words}`
}

// The answer is a plain boolean: it narrows nothing, since `getOrivon()` is the call that hands over the object.
export const inOrivon: boolean = isOrivon()
