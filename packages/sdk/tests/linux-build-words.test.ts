// What a build of a Linux program says where it fails, and where it finds the program.
import { chmodSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeFiles } from './bundle-fixtures.ts'
import { temporary } from './bundle-support.ts'

const load = async (name: string): Promise<any> => await import(new URL(`../../site/linux/tool/${name}.js`, import.meta.url).href)

describe('a failed build of a Linux program', () => {
  it('knows a program made for this computer', async () => {
    const root = temporary()
    const head = Buffer.alloc(32)
    head.writeUInt32BE(0x7f454c46, 0)
    head.writeUInt16LE(2, 16)
    writeFiles(root, { app: head, 'a.o': head, 'libx.so.1': head, 'text.txt': 'x' })
    chmodSync(join(root, 'app'), 0o755)
    const { natives } = await load('product') as { natives: (dir: string) => string[] }
    expect(natives(root)).toEqual(['app'])
  })

  it('says the setting of orivon.json where a program forks', async () => {
    const { explain } = await load('missing') as { explain: (log: string) => string[] }
    expect(explain('orivon-cc: fork() is not in the "eh" build: build all of the program with ORIVON_BUILD=fork').join('\n')).toContain('"kind": "fork"')
  })
})

describe('a CMake program outside the build folder', () => {
  it('is found where CMake\'s file API says it is', async () => {
    const root = temporary()
    const out = join(root, 'build/orivon')
    writeFiles(root, {
      'release/app': Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]),
      'build/orivon/.cmake/api/v1/reply/target-app-x.json': JSON.stringify({ type: 'EXECUTABLE', artifacts: [{ path: '../../release/app' }] }),
      'build/orivon/.cmake/api/v1/reply/target-lib-y.json': JSON.stringify({ type: 'STATIC_LIBRARY', artifacts: [{ path: '../../release/lib.a' }] })
    })
    const { cmakeElsewhere } = await load('product') as { cmakeElsewhere: (out: string) => string[] }
    expect(cmakeElsewhere(out)).toEqual([join(root, 'release/app')])
  })
})
