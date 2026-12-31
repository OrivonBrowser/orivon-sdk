// The library archives as a developer meets them: packed from a prefix, added by the command, refused when changed.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SETS, withNeeds } from '../../tool/sets.js'
import { addLibs, copyData, listLibs, setsMark } from '../../tool/libs.js'
import { sourcesOf } from '../../libs/pack/licences.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const work = mkdtempSync(join(tmpdir(), 'libs-test-'))
const prefix = join(work, 'prefix')
const out = join(work, 'out')
const project = join(work, 'project')
const env = { ORIVON_LIBS: join(project, 'orivon-libs'), ORIVON_LINUX_CACHE: join(work, 'cache') }

const put = (path: string, text: string): void => {
  mkdirSync(join(prefix, path, '..'), { recursive: true })
  writeFileSync(join(prefix, path), text)
}
/** What a package would accept: the archive that was packed. */
const list = (): { from: string, files: Record<string, { sha256: string, size: number }> } => {
  const name = 'orivon-linux-libs-gl-eh.tar.xz'
  return { from: out, files: { [name]: { sha256: createHash('sha256').update(readFileSync(join(out, name))).digest('hex'), size: statSync(join(out, name)).size } } }
}
const add = async (from: string): Promise<string[]> => {
  const said: string[] = []
  await addLibs(['gl'], { kind: 'eh', from, env, list: list(), say: (line: string) => { said.push(line) } })
  return said
}

beforeAll(() => {
  put('lib/libold.a', 'old')
  const before = execFileSync('sh', [join(root, 'libs/pack/sums.sh'), prefix])
  writeFileSync(join(work, 'before'), before)
  put('lib/libEGL.a', 'egl')
  put('lib/libold.a', 'written over')
  put('lib/pkgconfig/egl.pc', `prefix=${prefix}\nlibdir=\${prefix}/lib\nLibs: -L${prefix}/lib -lEGL\n`)
  // A program for the web, which no archive holds, under a second name; and a script under one.
  put('bin/pacat', '\0asm')
  symlinkSync('pacat', join(prefix, 'bin/paplay'))
  put('bin/gl-script', '#!/bin/sh\n')
  symlinkSync('gl-script', join(prefix, 'bin/gl-other'))
  execFileSync('node', [join(root, 'libs/pack/pack.mjs'), 'gl', 'eh', '--prefix', prefix, '--before', join(work, 'before'), '--out', out], { stdio: 'pipe' })
  mkdirSync(project)
  // The base set stands in as already added.
  mkdirSync(join(project, 'orivon-libs/eh'), { recursive: true })
  writeFileSync(join(project, 'orivon-libs/eh/set-base.json'), '{}')
}, 60000)
afterAll(() => { rmSync(work, { recursive: true, force: true }) })

describe('the sets', () => {
  it('unpack what they stand on first', () => {
    expect(withNeeds(['gtk4'])).toEqual(['base', 'gl', 'gtk4'])
    expect(() => withNeeds(['gtk5'])).toThrow('there is no set')
  })

  it('name, for each source, a recipe that is there, with its pinned sum', () => {
    for (const set of Object.values(SETS) as { components: { recipe: string, licence: string }[] }[]) {
      for (const { recipe, licence } of set.components) {
        expect(licence).not.toBe('')
        const at = join(root, 'libs', `${recipe}.sh`)
        if (existsSync(at)) for (const one of sourcesOf(at, recipe)) expect(one).toMatchObject({ url: expect.stringMatching(/^https?:\/\/[^$]+$/), sum: expect.stringMatching(/^[0-9a-f]{64}$/) })
      }
    }
  })
})

describe('libs add', () => {
  it('unpacks what the set wrote, a .pc that finds its own prefix among it', async () => {
    expect((await add(out)).join()).toContain('added gl (eh)')
    const at = join(project, 'orivon-libs/eh')
    expect(readFileSync(join(at, 'lib/libold.a'), 'utf8')).toBe('written over')
    expect(readFileSync(join(at, 'lib/pkgconfig/egl.pc'), 'utf8')).toBe('prefix=${pcfiledir}/../..\nlibdir=${prefix}/lib\nLibs: -L${prefix}/lib -lEGL\n')
    expect(listLibs(env).find((each: { name: string }) => each.name === 'gl')).toMatchObject({ added: ['eh'] })
  })

  it('holds no name that leads to a program left out', () => {
    const packed = execFileSync('tar', ['-tf', join(out, 'orivon-linux-libs-gl-eh.tar.xz')]).toString().split('\n')
    expect(packed.filter((path) => path.startsWith('./bin/') && path !== './bin/').sort()).toEqual(['./bin/gl-other', './bin/gl-script'])
  })

  it('takes this version of a set that a kept folder holds from another, whichever set is named', async () => {
    const at = join(project, 'orivon-libs/eh')
    const record = (): { sha256?: string } => JSON.parse(readFileSync(join(at, 'set-gl.json'), 'utf8'))
    await add(out)
    const sum = record().sha256
    expect(sum).toMatch(/^[0-9a-f]{64}$/)
    expect(await add(out)).toEqual([])
    const mark = setsMark(at, ['gl'])
    // As a version that wrote no sum left it, with a library that is not this one's.
    writeFileSync(join(at, 'set-gl.json'), JSON.stringify({ name: 'gl', kind: 'eh', needs: ['base'] }))
    writeFileSync(join(at, 'lib/libEGL.a'), 'old egl')
    expect(setsMark(at, ['gl'])).not.toEqual(mark)
    const said: string[] = []
    await addLibs(['base'], { kind: 'eh', from: out, env, list: list(), say: (line: string) => { said.push(line) } })
    expect(said.join()).toContain('renewed gl (eh)')
    expect(readFileSync(join(at, 'lib/libEGL.a'), 'utf8')).toBe('egl')
    expect(record().sha256).toBe(sum)
    expect(setsMark(at, ['gl'])).toEqual(mark)
  })

  it('refuses an archive that is not the one the package was made with', async () => {
    rmSync(join(project, 'orivon-libs/eh/set-gl.json'))
    const changed = join(work, 'changed')
    mkdirSync(changed)
    writeFileSync(join(changed, 'orivon-linux-libs-gl-eh.tar.xz'), 'not it')
    await expect(add(changed)).rejects.toThrow('SHA-256')
    expect(existsSync(join(project, 'orivon-libs/eh/set-gl.json'))).toBe(false)
  })
})

describe('the data of a set, copied for a program', () => {
  it('keeps the XML of the settings schemas, where their descriptions are', async () => {
    const libs = join(work, 'data-libs')
    const schemas = join(libs, 'fork/share/glib-2.0/schemas')
    mkdirSync(schemas, { recursive: true })
    writeFileSync(join(libs, 'fork/set-base.json'), '{}')
    for (const name of ['gschemas.compiled', 'org.example.gschema.xml', 'gschema.dtd']) writeFileSync(join(schemas, name), name)
    await copyData(['base'], join(work, 'settings'), 'fork', { ...env, ORIVON_LIBS: libs })
    expect(readdirSync(join(work, 'settings/glib-2.0/schemas')).sort()).toEqual(['gschemas.compiled', 'org.example.gschema.xml'])
  })
})

describe('a set that is not there', () => {
  it('is refused by name for a kind of build it has none of', async () => {
    await expect(addLibs(['x11'], { kind: 'eh', env, say: () => {} })).rejects.toThrow('x11 has no eh build')
  })
  it('gives no data in silence', async () => {
    await expect(copyData(['gtk3'], join(work, 'data'), undefined, env)).rejects.toThrow('gtk3 is not added for the fork build')
    await expect(copyData(['base'], join(work, 'data'), 'fork', env)).rejects.toThrow('base is not added')
  })
})
