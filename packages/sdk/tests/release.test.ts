// `release ipns` over a project: the key it makes and keeps outside the project, the name it writes in `orivon.json`, the
// sequence that goes up, what stops it, and the package it writes.
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { publicKeyInName } from '../src/release/ipns.ts'
import * as words from '../src/words.ts'
import { ENV, builtCopy, projectFile } from './build-support.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { frozenCopy, run, temporary } from './bundle-support.ts'
import { unzip } from './release-unzip.ts'

const environment = (keys: string): NodeJS.ProcessEnv => ({ ...ENV, ORIVON_KEYS_DIR: keys })

const projectName = (root: string): string => (JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as { ipns: string }).ipns

const now = (): number => Math.floor(Date.now() / 1000)

const stateOf = (keys: string, name: string): { sequence: number, cid: string } => JSON.parse(readFileSync(join(keys, `${name}.json`), 'utf8')) as { sequence: number, cid: string }

function packageIn (out: readonly string[]): { path: string, files: Map<string, Buffer>, manifest: any } {
  const path = out.find((line) => line.startsWith('Package path: '))?.slice('Package path: '.length) ?? ''
  const files = new Map(unzip(readFileSync(path)).map((entry) => [entry.name, entry.bytes]))
  return { path, files, manifest: JSON.parse(files.get('orivon-console.json')?.toString() ?? 'null') }
}

describe('release ipns', () => {
  it('builds, makes a key, writes the package, and on the next run keeps the name and raises the sequence', async () => {
    const root = builtCopy()
    const keys = join(temporary(), 'keys')
    const started = now()
    const first = await run(root, environment(keys), 'release', 'ipns')
    expect(first.code, first.out.join('\n')).toBe(0)
    const name = projectName(root)
    expect(publicKeyInName(name)).toBeDefined()
    const { path, files, manifest } = packageIn(first.out)
    const cid = stateOf(keys, name).cid
    expect(first.out.slice(-5)).toEqual([words.releaseKeyCreated, words.releaseAdded(cid, name), words.releasePackage(path), '', words.LAUNCH_LINE])
    expect(path).toMatch(new RegExp(`${join(root, 'orivon-release')}.Built-site-\\d{4}-\\d\\d-\\d\\d\\.orivon-console\\.zip$`))
    expect([...files.keys()]).toEqual(['orivon-console.json', `blocks/ipfs-${cid}.car`, `records/${name}.bin`])
    expect(manifest).toMatchObject({ format: 'orivon-console/1', form: 'full', feeds: [], names: [], addons: [] })
    const car = files.get(`blocks/ipfs-${cid}.car`) as Buffer
    expect(manifest.blocks).toEqual([{ id: `ipfs:${cid}`, protocol: 'ipfs', root: cid, role: 'site', label: 'Built site', pointers: [name], names: [], bytes: expect.any(Number), car: { path: `blocks/ipfs-${cid}.car`, sha256: createHash('sha256').update(car).digest('hex') } }])
    expect(manifest.ipnsKeys).toEqual([{ id: name, label: 'Built site', value: `/ipfs/${cid}`, sequence: expect.any(Number), validUntil: expect.any(String), record: { path: `records/${name}.bin` } }])
    // The time in seconds, as GitHub's workflow numbers the records it signs.
    const sequence = manifest.ipnsKeys[0].sequence as number
    expect(sequence).toBeGreaterThanOrEqual(started)
    expect(sequence).toBeLessThanOrEqual(now())
    // Ten years, give or take the test's own time.
    expect(Math.abs(Date.parse(manifest.ipnsKeys[0].validUntil) - Date.now() - 87_672 * 3_600_000)).toBeLessThan(600_000)
    // No private key in the package, in any form.
    const seed = readFileSync(join(keys, `${name}.key`)).subarray(4, 36)
    const zip = readFileSync(path)
    for (const form of [seed, Buffer.from(seed.toString('base64')), Buffer.from(seed.toString('hex'))]) expect(zip.includes(form)).toBe(false)

    writeFileSync(join(root, 'orivon.json'), readFileSync(join(root, 'orivon.json'), 'utf8').replace('"Built site"', '"Built site, again"'))
    const second = await run(root, environment(keys), 'release', 'ipns')
    expect(second.code, second.out.join('\n')).toBe(0)
    expect(second.out).toContain(words.releaseKeyFound)
    expect(projectName(root)).toBe(name)
    const after = packageIn(second.out)
    expect(after.manifest.ipnsKeys[0].sequence).toBeGreaterThan(sequence)
    expect(after.manifest.blocks[0].root).not.toBe(cid)
    expect(stateOf(keys, name).sequence).toBe(after.manifest.ipnsKeys[0].sequence)
    expect(readdirSync(keys).sort()).toEqual([`${name}.json`, `${name}.key`])
  })

  it.skipIf(process.platform === 'win32')('keeps the key readable by its owner alone', async () => {
    const root = frozenCopy()
    const keys = join(temporary(), 'keys')
    expect((await run(root, environment(keys), 'release', 'ipns')).code).toBe(0)
    expect(statSync(keys).mode & 0o777).toBe(0o700)
    expect(statSync(join(keys, `${projectName(root)}.key`)).mode & 0o777).toBe(0o600)
  })

  it('stops when this computer does not hold the key of the project\'s name, and makes none', async () => {
    const root = frozenCopy()
    const keys = join(temporary(), 'keys')
    expect((await run(root, environment(keys), 'release', 'ipns')).code).toBe(0)
    const name = projectName(root)
    const elsewhere = join(temporary(), 'keys')
    const ran = await run(root, environment(elsewhere), 'release', 'ipns')
    expect(ran.code).toBe(1)
    expect(ran.out.at(-1)).toContain(words.releaseKeyMissing(name, join(elsewhere, `${name}.key`)))
    expect(existsSync(elsewhere)).toBe(false)
    expect(projectName(root)).toBe(name)

    writeFileSync(join(keys, `${name}.key`), 'not a key')
    const damaged = await run(root, environment(keys), 'release', 'ipns')
    expect(damaged.code).toBe(1)
    expect(damaged.out.at(-1)).toContain(words.releaseKeyDamaged(name, join(keys, `${name}.key`)))
  })

  it('declares an edited site folder again before it packs it, as hash would', async () => {
    const root = temporary()
    writeFiles(root, { 'orivon.json': '{"site":"site"}\n', 'site/index.html': '<!doctype html><title>Plain</title>\n', 'site/.well-known/orivon.json': '{"orivonApiVersion":0,"id":"com.example.plain","name":"Plain","version":"1.0.0","entry":"index.html","capabilities":{}}\n' })
    const keys = join(temporary(), 'keys')
    const first = await run(root, environment(keys), 'release', 'ipns')
    expect(first.code, first.out.join('\n')).toBe(0)
    const before = packageIn(first.out).manifest.blocks[0].root
    writeFileSync(join(root, 'site', 'index.html'), '<!doctype html><title>Plain, again</title>\n')
    const second = await run(root, environment(keys), 'release', 'ipns')
    expect(second.code, second.out.join('\n')).toBe(0)
    expect(packageIn(second.out).manifest.blocks[0].root).not.toBe(before)
  })

  it('writes the package where a file picker shows it, keeps git off it, and never puts it in the site of the next release', async () => {
    const root = temporary()
    writeFiles(root, {
      'orivon.json': '{"framework":"html","gate":"off","id":"com.example.pages","name":"Pages","version":"1.0.0"}\n',
      'index.html': '<!doctype html><title>Pages</title><p>one</p>\n',
      '.gitignore': 'node_modules\n'
    })
    const keys = join(temporary(), 'keys')
    const first = await run(root, environment(keys), 'release', 'ipns')
    expect(first.code, first.out.join('\n')).toBe(0)
    expect(packageIn(first.out).path.startsWith(join(root, 'orivon-release'))).toBe(true)
    expect(readFileSync(join(root, '.gitignore'), 'utf8')).toBe('node_modules\norivon-release/\n')
    const before = packageIn(first.out).manifest.blocks[0].root
    const second = await run(root, environment(keys), 'release', 'ipns')
    expect(second.code, second.out.join('\n')).toBe(0)
    // The same pages give the same CID: nothing of the first package is in the second site.
    expect(packageIn(second.out).manifest.blocks[0].root).toBe(before)
    expect(existsSync(join(root, 'dist', 'orivon-release'))).toBe(false)
  })

  it('takes one more than the last sequence when that is above the time, and the time when no last one is kept', async () => {
    const root = frozenCopy()
    const keys = join(temporary(), 'keys')
    expect((await run(root, environment(keys), 'release', 'ipns')).code).toBe(0)
    const name = projectName(root)
    const ahead = now() + 1_000_000
    writeFileSync(join(keys, `${name}.json`), JSON.stringify({ sequence: ahead, cid: 'x', validUntil: 'x' }))
    expect((await run(root, environment(keys), 'release', 'ipns')).code).toBe(0)
    expect(stateOf(keys, name).sequence).toBe(ahead + 1)
    writeFileSync(join(keys, `${name}.json`), JSON.stringify({ sequence: 3, cid: 'x', validUntil: 'x' }))
    expect((await run(root, environment(keys), 'release', 'ipns')).code).toBe(0)
    expect(stateOf(keys, name).sequence).toBeGreaterThanOrEqual(now() - 60)
    rmSync(join(keys, `${name}.json`))
    const ran = await run(root, environment(keys), 'release', 'ipns')
    expect(ran.code).toBe(0)
    expect(ran.out[0]).toBe(words.releaseKeyFound)
    expect(stateOf(keys, name).sequence).toBeGreaterThanOrEqual(now() - 60)
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('says where the key is that it made and could not name', async () => {
    const root = frozenCopy()
    const keys = join(temporary(), 'keys')
    chmodSync(join(root, 'orivon.json'), 0o444)
    const ran = await run(root, environment(keys), 'release', 'ipns')
    expect(ran.code).toBe(1)
    const [key] = readdirSync(keys)
    expect(ran.out.at(-1)).toContain(`The key is unused, at ${join(keys, key as string)}`)
  })

  it('stops where pack stops, with no key made', async () => {
    const root = builtCopy()
    projectFile(root, { version: undefined, build: { command: 'node make-site.mjs', output: 'build' }, capabilities: { nonsense: true } })
    const keys = join(temporary(), 'keys')
    const ran = await run(root, environment(keys), 'release', 'ipns')
    expect(ran.code).toBe(1)
    expect(existsSync(keys)).toBe(false)
  })

  it('takes ipns as its one target, and lists itself in the help', async () => {
    for (const argv of [['release'], ['release', 'ens']]) {
      const ran = await run(temporary(), {}, ...argv)
      expect(ran.code).toBe(2)
      expect(ran.err[0]).toContain('orivon-sdk release ipns')
    }
    expect((await run(temporary(), {}, '--help')).out.join('\n')).toContain('release ipns')
  })

  it('refuses an ipns in orivon.json that is no IPNS name', async () => {
    const root = frozenCopy()
    projectFile(root, { ipns: 'example.eth' })
    const ran = await run(root, environment(join(temporary(), 'keys')), 'release', 'ipns')
    expect(ran.code).toBe(1)
    expect(ran.out.join('\n')).toContain(words.projectIpns('example.eth'))
  })
})
