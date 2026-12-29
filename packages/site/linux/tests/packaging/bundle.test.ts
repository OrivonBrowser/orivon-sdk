// The page library, the page and the Workers as they are built: two builds of the same sources give the same bytes.

import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
// @ts-ignore: plain JavaScript that Node runs.
import { bundle } from '../../build/bundle.js'

const work = mkdtempSync(join(tmpdir(), 'bundle-'))
afterAll(() => { rmSync(work, { recursive: true, force: true }) })

function sums (dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((name) => join(dir, name)).filter((at) => statSync(at).isFile())
    .map((at) => `${relative(dir, at)} ${createHash('sha256').update(readFileSync(at)).digest('hex')}`).sort()
}

describe('the built display', () => {
  it('is the same bytes at every build', async () => {
    await bundle(join(work, 'one'))
    await bundle(join(work, 'two'))
    const one = sums(join(work, 'one'))
    expect(one.map((line) => line.split(' ')[0])).toEqual(expect.arrayContaining(['lib/index.js', 'lib/display.js', 'host/library.js', 'page/index.html', 'types/page/index.d.ts']))
    expect(sums(join(work, 'two'))).toEqual(one)
  }, 300_000)
})
