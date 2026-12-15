// `orivon`, the export of the page library: the browser's own `window.orivon` in Orivon, and in any other place an object of the
// same shape whose every member says so. Nothing here runs a page; the module is loaded in Node, which has no window.
import { join } from 'node:path'
import ts from 'typescript'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeOrivon } from '../src/testing/index.ts'

type Site = typeof import('../src/index.js')

const restore: Array<() => void> = []
afterEach(() => {
  for (const undo of restore.splice(0).reverse()) undo()
})

/** The module as a page loads it: evaluated once, now. */
async function load (): Promise<Site> {
  vi.resetModules()
  return import('../src/index.js')
}

/** The members of an object as a test reads them: a function is `async` when it rejects and `sync` when it throws; an object has members; `version` is a value. */
type Shape = { [name: string]: Shape | 'async' | 'sync' | 'value' }

/** What calling `call` with no argument does, outside Orivon: it rejects, it throws, or it answers. */
async function reaction (call: () => unknown): Promise<{ how: 'async' | 'sync', error: Error }> {
  let answer: unknown
  try {
    answer = call()
  } catch (error) {
    return { how: 'sync', error: error as Error }
  }
  try {
    await answer
  } catch (error) {
    return { how: 'async', error: error as Error }
  }
  throw new Error('the member answered, outside Orivon')
}

/** The members of the stand-in, found by calling each. */
async function shapeOfStandIn (value: object): Promise<Shape> {
  const shape: Shape = {}
  for (const name of Object.getOwnPropertyNames(value).sort()) {
    const member = Object.getOwnPropertyDescriptor(value, name)
    if (member?.get !== undefined) shape[name] = 'value'
    else if (typeof member?.value === 'function') shape[name] = (await reaction(member.value as () => unknown)).how
    else shape[name] = await shapeOfStandIn(member?.value as object)
  }
  return shape
}

/** The members of the `Orivon` interface of the contracts, as the compiler reads them: a function that returns a promise is `async`, one that does not is `sync`. */
function shapeOfType (): Shape {
  const root = join(import.meta.dirname, '..', '..', 'contracts', 'src', 'index.ts')
  const program = ts.createProgram([root], { strict: true, noEmit: true, allowImportingTsExtensions: true, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022, skipLibCheck: true })
  const checker = program.getTypeChecker()
  const file = program.getSourceFile(root) as ts.SourceFile
  const symbol = checker.getExportsOfModule(checker.getSymbolAtLocation(file) as ts.Symbol).find((exported) => exported.name === 'Orivon') as ts.Symbol
  const walk = (type: ts.Type): Shape => {
    const shape: Shape = {}
    for (const property of checker.getPropertiesOfType(type)) {
      const propertyType = checker.getTypeOfSymbolAtLocation(property, file)
      const signatures = propertyType.getCallSignatures()
      if (signatures.length > 0) {
        const promises = signatures.map((signature) => checker.getReturnTypeOfSignature(signature).getSymbol()?.getName() === 'Promise')
        shape[property.name] = promises.every(Boolean) ? 'async' : 'sync'
      } else if (propertyType.flags & ts.TypeFlags.Object) shape[property.name] = walk(propertyType)
      else shape[property.name] = 'value'
    }
    return Object.fromEntries(Object.entries(shape).sort(([a], [b]) => a.localeCompare(b)))
  }
  return walk(checker.getDeclaredTypeOfSymbol(symbol))
}

describe('orivon, where the page has the browser\'s object', () => {
  it('is that object itself, when the browser gave it to the page before the module was read', async () => {
    const fake = createFakeOrivon()
    restore.push(fake.install())
    const site = await load()
    expect(site.orivon).toBe(fake.orivon)
    expect(site.orivon).toBe(globalThis.orivon)
    expect(site.orivon.site).toBe(site.orivon.app)
  })

  it('reaches the browser\'s object when the page read the module first, in each call and in `version`', async () => {
    const site = await load()
    expect(site.isOrivon()).toBe(false)
    const fake = createFakeOrivon()
    restore.push(fake.install())
    expect(site.orivon.version).toBe(0)
    expect(await site.orivon.app.manifest()).toEqual(await (fake.orivon as NonNullable<typeof fake.orivon>).app.manifest())
    expect(fake.appCalls.filter((call) => call === 'app.manifest')).toHaveLength(2)
    const unsubscribe = site.orivon.site.onOpenUrl(() => undefined)
    expect(fake.openUrlRegistrations).toBe(1)
    expect(typeof unsubscribe).toBe('function')
  })

  it('follows the browser\'s object that is there at the call, so a test that installs a fake for each case reads the fake of that case', async () => {
    const site = await load()
    for (const state of ['registered', 'refused'] as const) {
      const fake = createFakeOrivon({ state })
      restore.push(fake.install())
      expect(await site.siteState()).toBe(state)
      await site.orivon.app.manifest().catch(() => undefined)
      expect(fake.appCalls.filter((call) => call === 'app.manifest')).toHaveLength(2)
      restore.pop()?.()
    }
  })
})

describe('orivon, where the page has none', () => {
  it('has the members of the Orivon type of the contracts, a function that rejects and a function that throws each where the type says a promise and where it says none', async () => {
    const site = await load()
    expect(await shapeOfStandIn(site.orivon)).toEqual(shapeOfType())
  })

  it('says in one sentence, naming the member, that the page is not running in Orivon and that isOrivon() tells', async () => {
    const site = await load()
    const { how, error } = await reaction(() => site.orivon.askAddress(['ETH_0_1']))
    expect(how).toBe('async')
    expect(error).toBeInstanceOf(Error)
    expect(error.message).toBe('orivon.askAddress needs Orivon, and this page is not running in it: isOrivon() tells whether it is.')
    expect(error.message.split(/[.!?](?:\s|$)/).filter((part) => part !== '')).toHaveLength(1)
  })

  it('throws at once where the browser\'s own member answers at once, the one that reads a file and the one that listens for links', async () => {
    const site = await load()
    expect(() => site.orivon.fs.readFileSync('/notes.txt')).toThrow('orivon.fs.readFileSync needs Orivon, and this page is not running in it')
    expect(() => site.orivon.app.onOpenUrl(() => undefined)).toThrow('orivon.app.onOpenUrl needs Orivon')
  })

  it('says it for `version` too, which a page reads to find out, and keeps `orivon.site` the one object `orivon.app` is', async () => {
    const site = await load()
    expect(() => site.orivon.version).toThrow('orivon.version needs Orivon')
    expect(site.orivon.site).toBe(site.orivon.app)
  })

  it('leaves the page that imports it alone: nothing is put on a global, and isOrivon() still says false', async () => {
    const before = Object.getOwnPropertyNames(globalThis)
    const site = await load()
    expect(site.orivon).toBeDefined()
    expect(Object.getOwnPropertyNames(globalThis)).toEqual(before)
    expect(site.isOrivon()).toBe(false)
    expect(site.getOrivon()).toBeNull()
  })

  it('is not mistaken for the browser\'s object by a library that checks for one: it is no thenable and it prints', async () => {
    const site = await load()
    expect(await Promise.resolve(site.orivon)).toBe(site.orivon)
    expect(() => JSON.stringify(site.orivon)).not.toThrow()
    expect(() => String(Object.keys(site.orivon))).not.toThrow()
  })
})
