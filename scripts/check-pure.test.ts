import { afterEach, describe, expect, it } from 'vitest'
import { checkPure } from './check-pure.ts'
import { cleanFiles, makeTree, removeTrees } from './fixture.ts'

afterEach(removeTrees)

const COPY = 'packages/contracts/src/capability-api.ts'

describe('checkPure', () => {
  it('accepts siblings and the contracts import of another package', async () => {
    const files = cleanFiles()
    const root = await makeTree({
      ...files,
      'packages/standards/src/a.ts': "import type { Orivon } from '@orivon/contracts'\nimport b from './b.json' with { type: 'json' }\nexport type X = Orivon\n",
      'packages/standards/src/b.json': '{}'
    })
    expect(await checkPure(root, { directories: ['packages/contracts/src/', 'packages/standards/src/'] })).toEqual([])
  })

  it('names the file, line and specifier of a node: module, a package and a path out of the package', async () => {
    const root = await makeTree({
      ...cleanFiles(),
      [COPY]: "export {}\nimport fs from 'node:fs'\nimport x from 'electron'\nimport y from '../../standards/src/y.ts'\n"
    })
    expect(await checkPure(root)).toEqual([
      { file: COPY, line: 2, what: expect.stringContaining('imports "node:fs", which is a module outside the package') },
      { file: COPY, line: 3, what: expect.stringContaining('imports "electron"') },
      { file: COPY, line: 4, what: expect.stringContaining('which leaves packages/contracts/') }
    ])
    expect((await checkPure(root))[0]?.what).toContain('the fix belongs to the Orivon side; never edit a synced file here')
  })

  it('refuses contracts importing itself, an untransformed .js specifier and a computed import', async () => {
    const root = await makeTree({
      ...cleanFiles(),
      [COPY]: "import type { A } from '@orivon/contracts'\nimport type { B } from './b.js'\nconst c = import(name)\n"
    })
    expect((await checkPure(root)).map((problem) => problem.line)).toEqual([1, 2, 3])
  })

  it('reads a listed code file outside the synced directories', async () => {
    const listed = JSON.parse(cleanFiles()['SOURCE.json'] as string) as { files: Record<string, unknown> }
    listed.files['packages/contracts/wit/x.ts'] = listed.files[COPY]
    const root = await makeTree({
      ...cleanFiles(),
      'SOURCE.json': JSON.stringify({ ...listed, repository: 'r', commit: 'c', orivonVersion: 'v', published: true, syncedAt: 's', generated: {} }),
      'packages/contracts/wit/x.ts': "import fs from 'node:fs'\n"
    })
    expect(await checkPure(root)).toEqual([{ file: 'packages/contracts/wit/x.ts', line: 1, what: expect.stringContaining('imports "node:fs"') }])
  })

  it('skips a file that is not code and an import inside a comment', async () => {
    const root = await makeTree({
      ...cleanFiles(),
      'packages/contracts/surface.txt': "import fs from 'node:fs'\n",
      [COPY]: "// import fs from 'node:fs'\nexport {}\n"
    })
    expect(await checkPure(root)).toEqual([])
  })
})
