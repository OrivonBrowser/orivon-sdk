// A picture the main process of an Electron app imports, from a module or by `require`, bundled with the real bundler and run.
import { describe, expect, it, vi } from 'vitest'
import { app, projectWith, run } from './electron-imports-support.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { partsOf, said } from './electron-parts-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

/** Bytes that are no text, as a picture's are. */
const PICTURE = Buffer.from(Array.from({ length: 48 }, (_, n) => 255 - n))

describe.skipIf(!SHIM_BOOTS)('a picture a part imports', () => {
  it('is its data: address, in an import and in a require', async () => {
    const made = await partsOf(projectWith(app("import picture from './art/dark.webp'\nglobalThis.__result = [picture, require('./art/dark.webp')]\n"), { 'art/dark.webp': PICTURE }))
    expect(said(made.findings, 'problem')).toEqual([])
    const address = `data:image/webp;base64,${PICTURE.toString('base64')}`
    expect(run(made)).toEqual([address, address])
  })
})
