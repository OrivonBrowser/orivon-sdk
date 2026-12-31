import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkManifest, run } from '../src/commands/check.ts'
import { knownTargets, loadCompat } from '../src/compat.ts'
import type { Io } from '../src/main.ts'
import { hint, problem } from '../src/findings.ts'
import { MANIFEST_PATH, diskSite } from '../src/site.ts'
import { DEFAULT_SETTINGS } from '../src/project.ts'
import * as words from '../src/words.ts'
import { run as runCommand, temporary } from './bundle-support.ts'
import { CONFIG, FIXTURES, REAL, TABLE, context, goodManifest, memorySite, goodFiles } from './support.ts'

function capture (cwd: string): { io: Io, out: string[], err: string[] } {
  const out: string[] = []
  const err: string[] = []
  return { io: { cwd, env: {}, out: (line) => out.push(line), err: (line) => err.push(line) }, out, err }
}

const parsed = (values: Record<string, string> = {}, ...switches: string[]): Parameters<typeof run>[0] => ({ values, switches: new Set(switches), positional: [] })
const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })
function copyOfGood (): string {
  const folder = mkdtempSync(join(tmpdir(), 'orivon-sdk-check-'))
  folders.push(folder)
  cpSync(join(FIXTURES, 'good'), folder, { recursive: true })
  return folder
}

describe('checkManifest', () => {
  const input = (manifest = goodManifest(), scoreHints = false): Parameters<typeof checkManifest>[0] => ({ manifest, site: context(manifest).site, config: CONFIG, entries: TABLE, target: REAL, scoreHints })

  it('finds nothing in the good manifest, and counts its integrations, types and codes', async () => {
    expect(await checkManifest(input())).toEqual({ findings: [], integrations: 1, types: ['name-resolution'], codes: ['IPFS_0_1', 'NAMES_0_1'] })
  })

  it('counts an entry that is no object as declared but not as a type, and the standards the root lists as codes', async () => {
    const manifest = goodManifest()
    manifest['standards'] = ['ETH_0_1']
    ;(manifest['integrations'] as unknown[]).push('x')
    const result = await checkManifest(input(manifest))
    expect(result).toMatchObject({ integrations: 2, types: ['name-resolution'], codes: ['ETH_0_1', 'IPFS_0_1', 'NAMES_0_1'] })
    expect(result.findings.map((finding) => finding.what)).toEqual([words.entryNotObject('integrations[1]', 'x')])
  })

  it('refuses a namespace that is a country\'s two-letter label and takes one that is not', async () => {
    const manifest = goodManifest()
    ;(manifest['integrations'] as Record<string, unknown>[])[0]!['namespaces'] = ['.uk']
    expect((await checkManifest(input(manifest))).findings).toEqual([problem(MANIFEST_PATH, words.namespaceCountry('integrations[0].namespaces[0]', '.uk'))])
    ;(manifest['integrations'] as Record<string, unknown>[])[0]!['namespaces'] = ['.acme']
    expect((await checkManifest(input(manifest))).findings).toEqual([])
  })

  it('reads the data a catalogue and a score provider ship the way the browser does: a stale feed and a misfiled verdict, with a placeholder address beside them', async () => {
    const manifest = goodManifest()
    const feed = '{"format":"orivon-catalogue/1","name":"Acme","entries":[]}\n'
    const stale = 'bafkreigvyhxlqn4ibss5rawjhnm2h6tpw7tivccvdjr5cizi3j3a2mh2wa'
    const id = `sha256:${'a'.repeat(64)}`
    manifest['integrations'] = [
      { type: 'catalogue', id: 'c', name: 'C', feed: `ipfs://${stale}` },
      { type: 'web3-score', id: 's', name: 'S', address: 'https://example.com/score', outputs: ['website'] }
    ]
    const files = {
      [MANIFEST_PATH]: JSON.stringify(manifest),
      'catalogue.json': feed.replace('Acme', 'Beta'),
      'score/provider.json': '{"standard":"orivon-web3-score/1","name":"S","bucketHexChars":2}',
      'score/website/79.json': JSON.stringify({ standard: 'orivon-web3-score/1', subject: 'website', bucket: '79', entries: [{ id }] })
    }
    const site = memorySite({ ...goodFiles(), ...files })
    const { findings } = await checkManifest({ manifest, site, config: CONFIG, entries: TABLE, target: REAL, scoreHints: false })
    // The files the manifest does not list as assets are a finding of their own, which this test is not about.
    const data = findings.filter((finding) => !finding.what.includes('not in assets'))
    expect(data.map((finding) => `${finding.level} ${finding.file} ${finding.what.split(' ')[0] ?? ''}`)).toEqual([
      'problem score/website/79.json entries[0].id',
      `warning ${MANIFEST_PATH} integrations[1].address`,
      `warning ${MANIFEST_PATH} integrations[0].feed`
    ])
    expect(data[0]?.what).toContain('move the verdict to score/website/9f.json')
  })

  it('holds a protocol\'s net to nothing of its own: the newest Orivon reads no such member, and its servers are capabilities.net', async () => {
    const manifest = goodManifest()
    ;(manifest['integrations'] as Record<string, unknown>[])[0] = { type: 'protocol', id: 'p', name: 'P', schemes: ['web3'], net: 'any' }
    const found = (await checkManifest(input(manifest))).findings.filter((finding) => finding.what.includes('"net"'))
    expect(found).toEqual([problem(MANIFEST_PATH, words.unknownField('integrations[0]', 'net'))])
    expect(REAL.integrationShape.types['protocol']?.map((property) => property.name)).not.toContain('net')
  })

  it('adds the hints of --score-hints only when asked', async () => {
    const manifest = goodManifest()
    ;(manifest['integrations'] as Record<string, unknown>[])[0] = { type: 'protocol', id: 'p', name: 'P', schemes: ['web3'] }
    expect((await checkManifest(input(manifest))).findings.filter((finding) => finding.level === 'hint')).toEqual([])
    expect((await checkManifest(input(manifest, true))).findings).toContainEqual(hint(MANIFEST_PATH, words.hintMayReach('integrations[0]', 'p', 'protocol')))
  })

  it('hints at Level 1 for a listing with no git, and at Level 4 for an entry that only uses codes', async () => {
    const found = (await checkManifest({ ...input(goodManifest(), true), config: { ...DEFAULT_SETTINGS, site: 'site' } })).findings
    expect(found).toEqual([hint(words.PROJECT_FILE, words.hintNoGit()), hint(MANIFEST_PATH, words.hintReachesNothing('integrations[0]', 'acme-names'))])
  })
})

describe('check run with --score-hints and a placeholder repository', () => {
  it('warns about the address of the templates, naming the project file, and counts the warning', async () => {
    const folder = copyOfGood()
    const placeholder = 'https://example.com/replace-with-your-repository.git'
    writeFileSync(join(folder, 'orivon.json'), JSON.stringify({ site: 'site', listing: { title: 'T', git: placeholder } }))
    const { io, out } = capture(folder)
    expect(await run(parsed({}, 'score-hints'), io)).toBe(0)
    expect(out[0]).toBe(`warning orivon.json: ${words.gitPlaceholder(placeholder)}`)
    expect(out.at(-2)).toMatch(/ · 0 problems, 1 warning/)
    const plain = capture(folder)
    await run(parsed(), plain.io)
    expect(plain.out.some((line) => line.startsWith('warning orivon.json'))).toBe(false)
  })
})

describe('check run with --score-hints on what init writes', () => {
  /** The name-resolution template with its default answers, written and hashed by init in a folder that goes away after the test. */
  async function scaffold (): Promise<string> {
    const root = temporary()
    const inited = await runCommand(root, {}, 'init', 'proj', '--template', 'name-resolution', '--yes')
    expect(inited.code, inited.out.join('\n')).toBe(0)
    return join(root, 'proj')
  }

  it('says the scaffold\'s entry, which declares codes and no net server, is eligible for Level 4, that the placeholder repository will not do, and that these are no rating', async () => {
    const ran = await runCommand(await scaffold(), {}, 'check', '--score-hints')
    expect(ran.code).toBe(0)
    expect(ran.out).toEqual([
      `warning orivon.json: ${words.gitPlaceholder('https://example.com/replace-with-your-repository.git')}`,
      `hint ${MANIFEST_PATH}: ${words.hintReachesNothing('integrations[0]', 'names')}`,
      words.HINT_NOT_A_RATING,
      words.summary(1, ['name-resolution'], ['NAMES_0_3'], 0, 1),
      words.closing(REAL.developerMode === true)
    ])
    expect(words.hintReachesNothing('integrations[0]', 'names')).toContain('is eligible for Level 4')
  })

  it('prints the line that says the hints are no rating whenever they were asked for, even when there is nothing to hint at, and never when they were not', async () => {
    const root = await scaffold()
    const manifestPath = join(root, 'site', MANIFEST_PATH)
    writeFileSync(manifestPath, JSON.stringify({ ...JSON.parse(readFileSync(manifestPath, 'utf8')) as object, integrations: [] }))
    writeFileSync(join(root, 'orivon.json'), JSON.stringify({ site: 'site', gate: 'off', listing: { git: 'https://github.com/acme-names/names.git' } }))
    // With no integration the manifest is a site's, whose page carries the link that makes Orivon find it.
    appendFileSync(join(root, 'site', 'index.html'), '<link rel="orivon-manifest" href=".well-known/orivon.json">\n')
    const asked = await runCommand(root, {}, 'check', '--score-hints')
    expect(asked.out.filter((line) => line.startsWith('hint '))).toEqual([])
    expect(asked.out).toContain(words.HINT_NOT_A_RATING)
    expect((await runCommand(root, {}, 'check')).out).not.toContain(words.HINT_NOT_A_RATING)
  })

  it('hints at Level 3 for a protocol, which the browser\'s table says can reach servers, and at Level 4 for a resolver that only uses codes', async () => {
    const manifest = goodManifest()
    const entries = manifest['integrations'] as Record<string, unknown>[]
    entries.push({ type: 'protocol', id: 'p', name: 'P', schemes: ['web3'] })
    delete entries[0]?.['uses']
    const found = (await checkManifest({ manifest, site: context(manifest).site, config: CONFIG, entries: TABLE, target: REAL, scoreHints: true })).findings.filter((finding) => finding.level === 'hint')
    expect(found).toEqual([hint(MANIFEST_PATH, words.hintReachesNothing('integrations[0]', 'acme-names')), hint(MANIFEST_PATH, words.hintMayReach('integrations[1]', 'p', 'protocol'))])
  })
})

describe('check run', () => {
  it('prints the summary and the closing line for the good site and exits 0', async () => {
    const { io, out, err } = capture(FIXTURES)
    expect(await run(parsed({ config: 'good/orivon.json' }), io)).toBe(0)
    expect(out).toEqual([words.summary(1, ['name-resolution'], ['IPFS_0_1', 'NAMES_0_1'], 0, 0), words.closing(REAL.developerMode === true)])
    expect(err).toEqual([])
  })

  it('closes with the steps that show the install plan\'s verdict when the targeted Orivon loads a folder, in the browser\'s own words', async () => {
    const { io, out } = capture(FIXTURES)
    expect(await run(parsed({ config: 'good/orivon.json' }), io, [{ ...REAL, developerMode: true }])).toBe(0)
    expect(out.at(-1)).toBe('The browser\'s install plan runs more checks: turn on "Unpacked integrations" (Settings > Developer), then Integrations > Unpacked > Add folder..., to see its verdict.')
  })

  it('closes by saying the targeted Orivon has no Unpacked integrations, and where the from-source steps are, when it has none or does not say', async () => {
    const said = 'The browser\'s install plan runs more checks, and the targeted Orivon has no Unpacked integrations: orivon-sdk dev --recipe prints the from-source steps.'
    const none = capture(FIXTURES)
    expect(await run(parsed({ config: 'good/orivon.json' }), none.io, [{ ...REAL, developerMode: false }])).toBe(0)
    expect(none.out.at(-1)).toBe(said)
    const old = { ...REAL } as Partial<typeof REAL>
    delete old.developerMode
    const silent = capture(FIXTURES)
    await run(parsed({ config: 'good/orivon.json' }), silent.io, [old as typeof REAL])
    expect(silent.out.at(-1)).toBe(said)
  })

  it('formats the summary as the manifest shows it', () => {
    expect(words.summary(2, ['a', 'b'], ['X_0_1'], 3, 1)).toBe('2 integrations · a, b · X_0_1 · 3 problems, 1 warning')
    expect(words.summary(0, [], [], 0, 0)).toBe('0 integrations · no types · no codes · 0 problems, 0 warnings')
  })

  it('prints one line per finding, problems and warnings, and exits 1 for the bad site', async () => {
    const { io, out } = capture(FIXTURES)
    expect(await run(parsed({ config: 'bad/orivon.json' }), io)).toBe(1)
    const lines = out.filter((line) => /^(problem|warning) /.test(line))
    expect(lines.length).toBeGreaterThan(40)
    expect(lines.every((line) => line.startsWith(`problem ${MANIFEST_PATH}: `) || line.startsWith(`warning ${MANIFEST_PATH}: `))).toBe(true)
    expect(out.at(-2)).toMatch(/^8 integrations · .* · \d+ problems, 4 warnings$/)
    expect(out.at(-1)).toBe(words.closing(REAL.developerMode === true))
  })

  it('exits 0 when there are warnings and no problem', async () => {
    const folder = copyOfGood()
    writeFileSync(join(folder, 'site/extra.txt'), 'x')
    const { io, out } = capture(folder)
    expect(await run(parsed(), io)).toBe(0)
    expect(out[0]).toBe(`warning ${MANIFEST_PATH}: ${words.assetUnlisted('extra.txt')}`)
  })

  it('refuses a "*" in a listen or a bind of the site\'s manifest, at the line the file writes it, and exits 1', async () => {
    const folder = copyOfGood()
    const file = join(folder, 'site/.well-known/orivon.json')
    writeFileSync(file, readFileSync(file, 'utf8').replace('"capabilities": {}', '"capabilities": {\n    "net": { "tcp": { "listen": { "local": [\n      "8080",\n      "*"\n    ] } } }\n  }'))
    const { io, out } = capture(folder)
    expect(await run(parsed(), io)).toBe(1)
    expect(out[0]).toBe(`problem ${MANIFEST_PATH}:11: ${words.bindPortWildcard('capabilities.net.tcp.listen.local[1]', 'listen')}`)
    expect(out.filter((line) => line.startsWith('problem '))).toHaveLength(1)
  })

  it('refuses a host of the site\'s manifest that writes "*" where only a domain may follow it, at the line the file writes it, and takes a sub-domain wildcard of a domain', async () => {
    const folder = copyOfGood()
    const file = join(folder, 'site/.well-known/orivon.json')
    writeFileSync(file, readFileSync(file, 'utf8').replace('"capabilities": {}', '"capabilities": {\n    "net": { "https": { "connect": [\n      "*.example.com:443",\n      "*.co.uk:443"\n    ] } }\n  }'))
    const { io, out } = capture(folder)
    expect(await run(parsed(), io)).toBe(1)
    expect(out.filter((line) => line.startsWith('problem '))).toEqual([`problem ${MANIFEST_PATH}:11: ${words.hostPublicSuffix('capabilities.net.https.connect[1]', '*.co.uk:443', 'co.uk', '*.example.co.uk:443')}`])
  })

  it('reads the project folder --config names as the orivon.json inside it, with or without a slash', async () => {
    for (const given of ['good', 'good/']) {
      const { io, out } = capture(FIXTURES)
      expect(await run(parsed({ config: given }), io), given).toBe(0)
      expect(out.at(-2)).toBe(words.summary(1, ['name-resolution'], ['IPFS_0_1', 'NAMES_0_1'], 0, 0))
    }
    const empty = capture(FIXTURES)
    expect(await run(parsed({ config: 'good/site' }), empty.io)).toBe(1)
    expect(empty.out).toEqual([`problem ${join('good/site', 'orivon.json')}: ${words.projectNoFile}`])
  })

  it('says how to make the project file when there is none, and stops', async () => {
    const { io, out } = capture(tmpdir())
    expect(await run(parsed({ config: 'nowhere/orivon.json' }), io)).toBe(1)
    expect(out).toEqual([`problem nowhere/orivon.json: ${words.projectMissing}`])
  })

  it('says the manifest is missing when the site folder has none, and gives the position of a syntax error', async () => {
    const folder = copyOfGood()
    const { io, out } = capture(folder)
    writeFileSync(join(folder, 'orivon.json'), '{ "site": "elsewhere" }')
    expect(await run(parsed(), io)).toBe(1)
    expect(out).toEqual([`problem ${MANIFEST_PATH}: ${words.manifestMissing('elsewhere', MANIFEST_PATH)}`])
    writeFileSync(join(folder, 'site/.well-known/orivon.json'), '{ "id": }')
    writeFileSync(join(folder, 'orivon.json'), '{ "site": "site" }')
    const second = capture(folder)
    expect(await run(parsed(), second.io)).toBe(1)
    expect(second.out[0]).toMatch(/^problem \.well-known\/orivon\.json: is not valid JSON, at line 1 column 9: /)
  })

  it('targets the Orivon --target names, or the project file does, and refuses one it holds no entry for', async () => {
    const { io, out, err } = capture(FIXTURES)
    expect(await run(parsed({ config: 'good/orivon.json', target: REAL.commit.slice(0, 9) }), io)).toBe(0)
    expect(out[0]).toContain('1 integration · ')
    const unknown = capture(FIXTURES)
    expect(await run(parsed({ config: 'good/orivon.json', target: 'v9.9.9' }), unknown.io)).toBe(2)
    expect(unknown.err).toEqual([words.usageError(words.unknownTarget('v9.9.9', knownTargets(loadCompat())))])
    const folder = copyOfGood()
    writeFileSync(join(folder, 'orivon.json'), '{ "site": "site", "orivon": "v9.9.9" }')
    const configured = capture(folder)
    expect(await run(parsed(), configured.io)).toBe(1)
    expect(configured.out).toEqual([`problem orivon.json: ${words.projectOrivon('v9.9.9', knownTargets(loadCompat()))}`])
    expect(err).toEqual([])
  })

  it('prints the hints and what they are not, after the findings, with --score-hints', async () => {
    const { io, out } = capture(FIXTURES)
    expect(await run(parsed({ config: 'good/orivon.json' }, 'score-hints'), io)).toBe(0)
    expect(out).toEqual([
      `hint ${MANIFEST_PATH}: ${words.hintReachesNothing('integrations[0]', 'acme-names')}`,
      words.HINT_NOT_A_RATING,
      words.summary(1, ['name-resolution'], ['IPFS_0_1', 'NAMES_0_1'], 0, 0),
      words.closing(REAL.developerMode === true)
    ])
  })
})

describe('the good fixture on disk', () => {
  it('lists the files the rules read', () => {
    expect(diskSite(join(FIXTURES, 'good/site')).files()).toEqual(Object.keys(goodFiles()).sort())
    expect(memorySite({}).files()).toEqual([])
  })
})

describe('check and the size of storage', () => {
  it('warns where a site may write files and names no size', async () => {
    for (const [fs, warned] of [[{}, true], [{ quotaBytes: 1 }, false]] as const) {
      const folder = copyOfGood()
      const at = join(folder, 'site', MANIFEST_PATH)
      const manifest = JSON.parse(readFileSync(at, 'utf8')) as { capabilities?: Record<string, unknown> }
      writeFileSync(at, JSON.stringify({ ...manifest, capabilities: { ...manifest.capabilities, fs } }))
      const { io, out } = capture(folder)
      await run(parsed(), io)
      expect(out.join('\n').includes('names no size')).toBe(warned)
    }
  })
})
