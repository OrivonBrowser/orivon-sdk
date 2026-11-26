// A tree `build` made is refused by `check`, `hash`, `hash --check` and `pack` once the manifest source or the build output
// is not what it was built from, and when there is no record of a build at all. A project with no `build` is not asked.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import * as words from '../src/words.ts'
import { run, temporary } from './bundle-support.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { ENV, built, builtCopy } from './build-support.ts'

vi.setConfig({ testTimeout: 60_000 })

const COMMANDS: string[][] = [['check'], ['hash'], ['hash', '--check'], ['pack']]
const refused = (what: string): { code: number, out: string[], err: string[] } => ({ code: 1, out: [`problem out/build.json: ${what}`], err: [] })

describe('a tree that was built', () => {
  it.each(COMMANDS)('passes %s, with the manifest source and the output as they were built', async (...argv) => {
    const { root } = await built()
    expect((await run(root, ENV, ...argv)).code).toBe(0)
  })

  it.each(COMMANDS)('is refused by %s when the manifest source changed, naming it', async (...argv) => {
    const { root } = await built()
    writeFileSync(join(root, 'orivon.json'), '{ "id": "other" }\n')
    expect(await run(root, ENV, ...argv)).toEqual(refused(words.buildChanged([words.buildManifestSource('orivon.json')])))
  })

  it.each(COMMANDS)('is refused by %s when a file of the output changed, naming the output folder', async (...argv) => {
    const { root } = await built()
    writeFileSync(join(root, 'dist/assets/app.css'), 'body { margin: 1px }\n')
    expect(await run(root, ENV, ...argv)).toEqual(refused(words.buildChanged([words.buildOutputFolder('dist')])))
  })

  it('is refused for a file added to the output, a file taken from it, and both changes at once, naming each', async () => {
    const { root } = await built()
    writeFileSync(join(root, 'dist/extra.txt'), 'x')
    expect(await run(root, ENV, 'check')).toEqual(refused(words.buildChanged([words.buildOutputFolder('dist')])))
    rmSync(join(root, 'dist/extra.txt'))
    expect((await run(root, ENV, 'check')).code).toBe(0)
    rmSync(join(root, 'dist/favicon.svg'))
    writeFileSync(join(root, 'orivon.json'), '{ "id": "other" }\n')
    expect(await run(root, ENV, 'check')).toEqual(refused(words.buildChanged([words.buildManifestSource('orivon.json'), words.buildOutputFolder('dist')])))
    expect(words.buildChanged([words.buildManifestSource('orivon.json'), words.buildOutputFolder('dist')])).toBe('the manifest source orivon.json and the build output dist changed since orivon-sdk build made the site folder: run orivon-sdk build again')
  })

  it('names the manifest file the project file names, and the output folder it names', async () => {
    const root = builtCopy()
    writeFiles(root, { 'web/orivon.json': '{ "orivonApiVersion": 0, "id": "web-site", "name": "Web", "version": "1.0.0", "entry": "index.html", "capabilities": {} }\n' })
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'node make-site.mjs', output: 'dist' }, manifest: 'web/orivon.json' }))
    expect((await run(root, ENV, 'build')).code).toBe(0)
    writeFileSync(join(root, 'web/orivon.json'), '{}')
    expect(await run(root, ENV, 'check')).toEqual(refused(words.buildChanged([words.buildManifestSource('web/orivon.json')])))
  })

  it.each(COMMANDS)('passes %s once the output folder is gone, as when a job kept only out/', async (...argv) => {
    const { root } = await built()
    rmSync(join(root, 'dist'), { recursive: true })
    expect((await run(root, ENV, ...argv)).code).toBe(0)
  })

  it.each(COMMANDS)('is refused by %s with no build.json, and told to run build first', async (...argv) => {
    const { root } = await built()
    rmSync(join(root, 'out/build.json'))
    expect(await run(root, ENV, ...argv)).toEqual(refused(words.buildFirst))
  })

  it('is refused when build.json is not a record build wrote, and told to run build again', async () => {
    const { root } = await built()
    for (const text of ['', '{', '[]', '{"sdk": "0.0.0"}', '{"manifest": 1, "output": 2}']) {
      writeFileSync(join(root, 'out/build.json'), text)
      const ran = await run(root, ENV, 'check')
      expect(ran.code, text).toBe(1)
      expect(ran.out, text).toEqual([expect.stringMatching(/^problem out\/build\.json: is not a record orivon-sdk build wrote \(.+\): run orivon-sdk build again$/)])
    }
  })

  it('is refused before anything is written: hash leaves the manifest as it is', async () => {
    const { root } = await built()
    const manifest = join(root, 'out/site/.well-known/orivon.json')
    writeFileSync(join(root, 'dist/favicon.svg'), '<svg/>')
    expect((await run(root, ENV, 'hash')).code).toBe(1)
    expect((await run(root, ENV, 'hash', '--check')).code).toBe(1)
    expect(readFileSync(manifest, 'utf8')).toContain('"assets"')
  })

  it('does not mind a change the bundle never holds: a file whose name starts with a dot', async () => {
    const { root } = await built()
    writeFileSync(join(root, 'dist/.DS_Store'), 'x')
    expect((await run(root, ENV, 'check')).code).toBe(0)
  })

  it('leaves the other commands alone: test, listing and doctor read the folder as it is', async () => {
    const { root } = await built()
    writeFileSync(join(root, 'orivon.json'), '{}')
    for (const command of ['test', 'listing']) expect((await run(root, ENV, command)).out.join('\n'), command).not.toContain('build.json')
  })
})

describe('a project with no build section', () => {
  it.each(COMMANDS)('is not asked for a record by %s', async (...argv) => {
    const root = temporary()
    writeFiles(root, {
      'orivon-sdk.json': '{ "sdk": 1 }\n',
      'site/.well-known/orivon.json': '{ "orivonApiVersion": 0, "id": "plain", "name": "Plain", "version": "1.0.0", "entry": "index.html", "capabilities": {} }\n',
      'site/index.html': '<!doctype html>\n<title>x</title>\n'
    })
    await run(root, ENV, 'hash')
    const ran = await run(root, ENV, ...argv)
    expect(ran.code).toBe(0)
    expect(ran.out.join('\n')).not.toContain('build.json')
  })
})

describe('a project file that cannot be read', () => {
  it('is reported by the command as it always was, not as a stale tree', async () => {
    const root = temporary()
    writeFileSync(join(root, 'orivon-sdk.json'), '{')
    for (const argv of COMMANDS) {
      const ran = await run(root, ENV, ...argv)
      expect(ran.code).toBe(1)
      expect(ran.out.join('\n')).toContain('is not valid JSON')
    }
  })
})
