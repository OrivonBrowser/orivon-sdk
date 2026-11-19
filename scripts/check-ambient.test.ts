import { afterEach, describe, expect, it } from 'vitest'
import { DOM_OWN, THIRD_PARTY, checkAmbient, declaredOnWindow, importedTypes, windowNames } from './check-ambient.ts'
import { cleanFiles, makeTree, removeTrees } from './fixture.ts'

afterEach(removeTrees)

const GLOBALS = 'packages/contracts/globals.d.ts'

describe('windowNames', () => {
  it('counts window.<name> and skips a sentence that ends in "window."', () => {
    expect([...windowNames('a window.orivon, window.orivon.x and window.open( then the window.\nwindow.nostr')]).toEqual([['orivon', 2], ['open', 1], ['nostr', 1]])
  })
})

describe('declaredOnWindow', () => {
  it('reads the members of interface Window, ignoring nested types and other interfaces', () => {
    const text = 'declare global {\n  interface Window {\n    readonly a?: A\n    readonly b: { c: 1\n      d: 2 }\n    e(): void\n  }\n  interface Other { readonly z: 1 }\n}\n'
    expect(declaredOnWindow(text)).toEqual(['a', 'b', 'e'])
    expect(declaredOnWindow('interface Other {}')).toBeUndefined()
  })
})

describe('importedTypes', () => {
  it('lists the names taken from ./src/, without type modifiers or aliases', () => {
    expect(importedTypes("import type { A, type B, C as D } from './src/index.ts'\nimport type { E } from 'other'\n")).toEqual(['A', 'B', 'C'])
  })
})

describe('checkAmbient', () => {
  it('accepts a declaration equal to what the contracts say, without the DOM\'s and a third party\'s names', async () => {
    expect(await checkAmbient(await makeTree(cleanFiles()))).toEqual([])
    expect(Object.keys(DOM_OWN)).toEqual(['open', 'opener'])
    expect(Object.keys(THIRD_PARTY)).toEqual(['nostr'])
  })

  it('names a window global the contracts use and the declaration lacks', async () => {
    const files = cleanFiles()
    const root = await makeTree({ ...files, 'packages/contracts/src/extra.ts': '// reached as window.newGlobal\nexport {}\n' })
    expect(await checkAmbient(root)).toEqual([{ file: GLOBALS, what: 'does not declare Window.newGlobal, which packages/contracts/src/extra.ts names as window.newGlobal' }])
  })

  it('names a declared global no contract uses', async () => {
    const globals = (cleanFiles()[GLOBALS] as string).replace('readonly orivon?: Orivon\n', 'readonly orivon?: Orivon\n    readonly ghost?: Orivon\n')
    const found = await checkAmbient(await makeTree({ ...cleanFiles(), [GLOBALS]: globals }))
    expect(found).toEqual([{ file: GLOBALS, what: expect.stringContaining('declares Window.ghost, which no synced contract names') }])
  })

  it('names a type the declaration imports that the snapshot does not export, as an interface or a type', async () => {
    const files = cleanFiles()
    const root = await makeTree({ ...files, 'packages/contracts/surface.txt': '== a.ts\nexport interface OrivonIntegrationHost {\n}\nexport const Orivon = 1\n' })
    expect(await checkAmbient(root)).toEqual([{ file: GLOBALS, what: expect.stringContaining('names Orivon, which packages/contracts/surface.txt does not export') }])
    const alias = await makeTree({ ...files, 'packages/contracts/surface.txt': '== a.ts\nexport type Orivon = {}\nexport interface OrivonIntegrationHost {\n}\n' })
    expect(await checkAmbient(alias)).toEqual([])
  })

  it('names a missing declaration file, one without Window, and one importing nothing', async () => {
    const files = cleanFiles()
    delete files[GLOBALS]
    expect(await checkAmbient(await makeTree(files))).toEqual([{ file: GLOBALS, what: expect.stringContaining('is missing') }])
    expect(await checkAmbient(await makeTree({ ...cleanFiles(), [GLOBALS]: 'export {}\n' }))).toEqual([{ file: GLOBALS, what: 'declares no `interface Window`' }])
    const bare = 'declare global {\n  interface Window {\n    readonly orivon?: unknown\n    readonly orivonIntegration?: unknown\n  }\n}\nexport {}\n'
    expect(await checkAmbient(await makeTree({ ...cleanFiles(), [GLOBALS]: bare }))).toEqual([{ file: GLOBALS, what: expect.stringContaining('names no type imported from ./src/') }])
  })
})
