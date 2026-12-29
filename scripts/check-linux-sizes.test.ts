import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { DOWNLOADS, PAGE, checkLinuxSizes } from './check-linux-sizes.ts'
import { makeTree, removeTrees } from './fixture.ts'
import { REPO_ROOT } from './lib.ts'

afterEach(removeTrees)

const MB = 1024 * 1024
const list = JSON.stringify({ files: {
  'orivon-linux-libs-gl-fork.tar.xz': { size: 0.075 * MB },
  'orivon-linux-libs-gtk3-fork.tar.xz': { size: 7.1 * MB },
  'orivon-linux-libs-gtk4-fork.tar.xz': { size: 5.8 * MB },
  'orivon-linux-libs-qt6-eh.tar.xz': { size: 62.4 * MB }
} })

it('names each line whose size is not the download\'s, and writes it', async () => {
  const root = await makeTree({ [DOWNLOADS]: list, [PAGE]: '| `gl` (0.1 MB) |\n| `gtk3`, `gtk4` (9 MB) |\n| `qt6` (65 MB) |\n' })
  expect((await checkLinuxSizes(root)).map((each) => each.line)).toEqual([2, 3])
  expect(await checkLinuxSizes(root, true)).toEqual([])
  expect(await readFile(join(root, PAGE), 'utf8')).toBe('| `gl` (0.1 MB) |\n| `gtk3`, `gtk4` (7 and 6 MB) |\n| `qt6` (62 MB) |\n')
  expect(await checkLinuxSizes(root)).toEqual([])
})

it('refuses a size for a set with no download', async () => {
  const root = await makeTree({ [DOWNLOADS]: list, [PAGE]: '| `sdl9` (1 MB) |\n' })
  expect(await checkLinuxSizes(root)).toEqual([{ file: PAGE, what: expect.stringContaining('"sdl9"') }])
})

it('holds for this repository', async () => {
  expect(await checkLinuxSizes(REPO_ROOT)).toEqual([])
})
