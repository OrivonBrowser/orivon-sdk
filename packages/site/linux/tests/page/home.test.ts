import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { furnish } from '../../src/page/home.js'

it('gives a home the folders in which a program makes its own without making their parents', async () => {
  const home = mkdtempSync(join(tmpdir(), 'home-'))
  await furnish(home)
  mkdirSync(join(home, '.config/galculator'))
  await furnish(home)
  expect(['.config/galculator', '.local/share', '.cache'].map((path) => existsSync(join(home, path)))).toEqual([true, true, true])
  rmSync(home, { recursive: true })
})

it('leaves a home that takes no folder to the program', async () => {
  await expect(furnish('/orivon/app', async () => { throw new Error('ENOSPC') })).resolves.toBeUndefined()
})
