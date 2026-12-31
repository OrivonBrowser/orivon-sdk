// `build` carries what the visitor page shows of the site: the two pictures `gate` names, copied beside the visitor page's files as
// `site-icon.<ext>` and `site-background.<ext>`, and the four data attributes on the second tag. build.json records them, so a change of the
// text or of a picture asks for a build again; a picture over 1 MiB is a warning of build and check, never a refusal.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { VISITOR_FILES } from '../src/bundle/visitor.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { ENV, digestOf, pagesCopy, projectFile, treeOf } from './build-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const ICON = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const BACKGROUND = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 1"><rect width="2" height="1" fill="#123"/></svg>\n'
const GATE = { title: 'Acme "shop" & <co>', description: 'Buy and sell with no middleman.', icon: '.orivon/visitor-page/icon.png', background: '.orivon/visitor-page/background.svg' }
const ATTRIBUTES = ' data-title="Acme &quot;shop&quot; &amp; &lt;co&gt;" data-description="Buy and sell with no middleman." data-icon="site-icon.png" data-background="site-background.svg"'
const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex')
const PICTURES = digestOf(`site-icon.png\0${sha256(ICON)}\nsite-background.svg\0${sha256(BACKGROUND)}\n`)

/** The project of three pages, with `gate` and the two pictures where it names them. */
function invited (gate: Record<string, unknown> = GATE, icon: Buffer = ICON): string {
  const root = pagesCopy(gate)
  mkdirSync(join(root, '.orivon/visitor-page'), { recursive: true })
  writeFileSync(join(root, '.orivon/visitor-page/icon.png'), icon)
  writeFileSync(join(root, '.orivon/visitor-page/background.svg'), BACKGROUND)
  return root
}

const page = (root: string, path = 'index.html'): string => readFileSync(join(root, 'dist', path), 'utf8')
const recordOf = (root: string): { gate: Record<string, unknown> } => JSON.parse(readFileSync(join(root, '.orivon/build.json'), 'utf8')) as never
const refused = (...what: string[]): { code: number, out: string[], err: string[] } => ({ code: 1, out: [`problem .orivon/build.json: ${words.buildChanged(what)}`], err: [] })

describe('build, with the site\'s title, description and pictures', () => {
  it('copies the two pictures beside the visitor page\'s files, byte for byte, by the names the tag gives them', async () => {
    const root = invited()
    expect((await run(root, ENV, 'build')).code).toBe(0)
    expect(readFileSync(join(root, 'dist/orivon-gate/site-icon.png')).equals(ICON)).toBe(true)
    expect(readFileSync(join(root, 'dist/orivon-gate/site-background.svg'), 'utf8')).toBe(BACKGROUND)
    expect(treeOf(join(root, 'dist/orivon-gate'))).toEqual([...VISITOR_FILES, 'site-background.svg', 'site-icon.png'].sort())
  })

  it('writes the four as data attributes of the second tag on every page, the text escaped and the pictures by their names beside gate.js', async () => {
    const root = invited()
    await run(root, ENV, 'build')
    expect(page(root)).toContain(`<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js"${ATTRIBUTES}></script>`)
    expect(page(root, 'docs/guide/index.html')).toContain(`<script src="../../orivon-gate/gate.js"${ATTRIBUTES}></script>`)
  })

  it('writes the mode, the address and the mount ahead of them, as before', async () => {
    const root = invited({ mode: 'card', address: 'mysite.eth', ...GATE })
    await run(root, ENV, 'build')
    expect(page(root)).toContain(`<script src="orivon-gate/gate.js" data-mode="card" data-address="mysite.eth"${ATTRIBUTES}></script>`)
  })

  it('gives a project that names none of the four the visitor page\'s own: the default pictures among its files, and no attribute', async () => {
    const root = pagesCopy()
    await run(root, ENV, 'build')
    expect(treeOf(join(root, 'dist/orivon-gate'))).toEqual([...VISITOR_FILES].sort())
    expect(VISITOR_FILES).toEqual(expect.arrayContaining(['default-icon.svg', 'default-background.svg']))
    expect(page(root)).toContain('<script src="orivon-gate/gate.js"></script>')
  })

  it('writes a title and a description alone, and copies nothing more than the package\'s files', async () => {
    const root = pagesCopy({ title: 'Acme', description: 'Shop.' })
    await run(root, ENV, 'build')
    expect(page(root)).toContain('<script src="orivon-gate/gate.js" data-title="Acme" data-description="Shop."></script>')
    expect(treeOf(join(root, 'dist/orivon-gate'))).toEqual([...VISITOR_FILES].sort())
  })

  it('copies no picture and writes no attribute with the gate off', async () => {
    const root = invited({ mode: 'off', ...GATE })
    await run(root, ENV, 'build')
    expect(existsSync(join(root, 'dist/orivon-gate'))).toBe(false)
    expect(page(root)).not.toContain('data-title')
  })

  it('refuses a picture that is not there before anything runs, and writes nothing', async () => {
    const root = pagesCopy(GATE)
    const ran = await run(root, ENV, 'build')
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([`problem orivon.json: ${words.projectGatePictureMissing('gate.icon', GATE.icon)}`, `problem orivon.json: ${words.projectGatePictureMissing('gate.background', GATE.background)}`])
    expect(existsSync(join(root, 'dist'))).toBe(false)
  })
})

describe('a picture over 1 MiB', () => {
  it('is a warning of build and of check, at its path, and the site is built', async () => {
    const big = Buffer.concat([ICON, Buffer.alloc(1024 * 1024)])
    const root = invited(GATE, big)
    const built = await run(root, ENV, 'build')
    const said = `warning ${GATE.icon}: ${words.visitorPictureLarge('gate.icon', big.length)}`
    expect(built.code).toBe(0)
    expect(built.out).toContain(said)
    const checked = await run(root, ENV, 'check')
    expect(checked.code).toBe(0)
    expect(checked.out).toContain(said)
    expect(words.visitorPictureLarge('gate.icon', big.length)).toBe('gate.icon is 1.0 MiB, more than 1 MiB: every visitor whose browser is not Orivon downloads it before the visitor page is whole, so a smaller picture shows sooner')
  })
})

describe('what build.json records of them', () => {
  it('is the four as orivon.json writes them and a digest of the pictures as they were copied', async () => {
    const root = invited()
    await run(root, ENV, 'build')
    expect(recordOf(root).gate).toEqual({ mode: 'page', ...GATE, files: expect.stringMatching(/^sha256:/), pictures: PICTURES })
  })

  it('asks for a build again when the title or the description changed, naming them', async () => {
    const root = invited()
    await run(root, ENV, 'build')
    projectFile(root, { gate: { ...GATE, title: 'Acme market' } })
    expect(await run(root, ENV, 'check')).toEqual(refused(words.buildGateText))
    projectFile(root, { gate: { ...GATE, description: undefined } })
    expect(await run(root, ENV, 'hash', '--check')).toEqual(refused(words.buildGateText))
  })

  it('asks for a build again when a picture changed, by its bytes or by its path, naming the pictures', async () => {
    const root = invited()
    await run(root, ENV, 'build')
    writeFileSync(join(root, '.orivon/visitor-page/icon.png'), Buffer.concat([ICON, ICON]))
    expect(await run(root, ENV, 'pack')).toEqual(refused(words.buildGatePictures))
    await run(root, ENV, 'build')
    writeFileSync(join(root, 'logo.png'), ICON)
    projectFile(root, { gate: { ...GATE, icon: 'logo.png' } })
    expect(await run(root, ENV, 'check')).toEqual(refused(words.buildGatePictures))
  })

  it('passes check, hash --check and pack when nothing changed', async () => {
    const root = invited()
    await run(root, ENV, 'build')
    for (const argv of [['check'], ['hash', '--check'], ['pack']]) expect((await run(root, ENV, ...argv)).code, argv.join(' ')).toBe(0)
  })
})
