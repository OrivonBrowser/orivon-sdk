// docs/build/web3sites.mdx held to the SDK, one row for each promise: the command lines, the `orivon.json` blocks, the printed blocks,
// the thirteen permissions, what detection cannot see, the manifest metadata, and the three examples in each framework.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { describe, expect, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { detect } from '../src/detect/index.ts'
import { warning } from '../src/findings.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { atPath, brokenLinks, builtInsLoaded, builtTemplate, checkedTemplate, compilerIssues, fits, lineOf, manifestKeys, reportMemberRows, schemaIssues, supportData, tableFromData, templateNeeds, withPackages, withShim } from './docs-pages-checks.ts'
import { builtCopy, projectFile } from './build-support.ts'
import { directivesOfReach, mediaLeftOut, problemsOfHosts } from './docs-pages-hosts.ts'
import { importBuilt } from './own-bundler-support.ts'
import { CANNOT_SEE, PERMISSIONS, reactProject, reportSite } from './docs-pages-fixtures.ts'
import { expectDefaultThenFull } from './docs-pages-report.ts'
import { NAVIGATION, answers, at, atPort, getAs, blockAfter, initIn, rowAt, commandTable, composed, detected, fails, holds, manifestOf, pageOf, plainSite, projectOf, runCli, servedAt, startOutput, templateDir, templateWith, treeOf, whilePreviewing, whileServing, writeFolder, writeFolderWithVite } from './docs-pages-support.ts'
import { orivon } from '../src/adapters/vite-plugin.ts'
import { loadProject, makingOf } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { shimRoot } from '../src/shim-location.ts'
import * as words from '../src/words.ts'

vi.setConfig({ testTimeout: 60_000 })

const page = await pageOf('web3sites')
/** `web3sites.mdx:<line>` of the line that matches `needle`. */
const where = (needle: RegExp): string => lineOf('web3sites', needle)
const code = (cell: string | undefined): string => (cell ?? '').replace(/^`|`$/g, '')
const tableOf = (header: string) => {
  const found = page.tables.find((table) => table.header[0] === header)
  if (found === undefined) throw new Error(`web3sites.mdx has no table headed ${header}`)
  return found
}
const blockOf = (lang: string, heading: string, first: string) => {
  const found = page.fences.find((fence) => fence.lang === lang && fence.heading === heading && fence.body.startsWith(first))
  if (found === undefined) throw new Error(`web3sites.mdx has no ${lang} block under ${heading} that starts ${first}`)
  return found
}

describe('the command lines', () => {
  const lines = [
    ...page.fences.filter((fence) => fence.lang === 'bash').flatMap((fence) => fence.body.split('\n').map((line, index) => ({ line, place: `${at(fence)}+${String(index)}` }))),
    ...page.inlineCode.map((span) => ({ line: span.text, place: at(span) }))
  ].filter(({ line }) => line.startsWith('npx orivon-sdk'))

  holds('are the four the page has: init, start, build and init --desktop', () => {
    expect(lines.map(({ line }) => line)).toEqual(['npx orivon-sdk init', 'npx orivon-sdk start', 'npx orivon-sdk build', 'npx orivon-sdk init --desktop'])
  })

  for (const { line, place } of lines) {
    holds(`${place} \`${line}\` is a command line the command table takes`, async () => {
      const parsed = await (await commandTable())(line.replace(/^npx orivon-sdk\s+/, '').split(/\s+/))
      expect(parsed).toEqual({ ok: true, message: '' })
    })
  }
})

describe('the orivon.json blocks', () => {
  for (const fence of page.fences.filter((candidate) => candidate.title === 'orivon.json')) {
    holds(`${at(fence)} loads, and composes a manifest the manifest schema accepts`, () => {
      const dir = writeFolder({ 'orivon.json': fence.body, 'package.json': '{ "name": "acme-shop", "version": "1.0.0" }\n' })
      const loaded = loadProject(dir)
      expect(loaded.findings.filter((finding) => finding.level === 'problem')).toEqual([])
      const manifest = composeManifest(projectOf(dir), { uses: [], rows: [], capabilities: {}, warnings: [] })
      expect(manifest.problems.filter((finding) => finding.level === 'problem')).toEqual([])
      expect(schemaIssues(manifest.manifest as unknown as Record<string, unknown>)).toEqual([])
    })
  }
})

describe('the printed blocks', () => {
  const nodeExample = page.fences.filter((fence) => fence.variant?.example === 'NodeModules' && fence.variant.framework === 'react')[0]
  const reactSite = (): Record<string, string> => ({ ...plainSite("import './App.tsx'\n", 'src/main.ts'), 'src/App.tsx': nodeExample?.body ?? '' })

  holds(`${at(blockOf('text', 'Your first Web3site', 'Web3site ready'))} \`start\` prints the ready line alone on its line, with the address it listens on`, async () => {
    const { lines, port } = await startOutput(reactSite())
    const ready = blockOf('text', 'Your first Web3site', 'Web3site ready').body
    expect(lines.filter((line) => line.startsWith('Web3site ready'))).toEqual([atPort(ready, port)])
  })

  holds(`${at(blockOf('text', 'Permissions', 'Permissions'))} \`start\` prints the Permissions block of the React example, byte for byte`, async () => {
    const { text, port } = await startOutput(reactSite())
    expect(blockAfter(text, 'Permissions')).toBe(atPort(blockOf('text', 'Permissions', 'Permissions').body, port))
  })

  holds(`${at(blockOf('text', 'Permissions', 'Permissions'))} \`build\` prints the Permissions block of the React example, byte for byte`, withShim('aliases', async () => {
    const run = await runCli(writeFolderWithVite(reactProject(nodeExample?.body ?? '')), ['build'], undefined, 60_000)
    expect(run.code, run.text).toBe(0)
    expect(blockAfter(run.text, 'Permissions')).toBe(blockOf('text', 'Permissions', 'Permissions').body)
  }))

  const ready = blockOf('text', 'Your first Web3site', 'Web3site ready')
  holds(`${at(ready)} the address is loopback at port 4780 when orivon.json names no port, and \`start\` answers on loopback alone`, async () => {
    const address = new URL(/http:\/\/\S+/.exec(ready.body)?.[0] ?? '')
    expect(address.hostname).toBe('127.0.0.1')
    expect(projectOf(writeFolder(reactSite())).settings.port).toBe(Number(address.port))
    const others = Object.values(networkInterfaces()).flat().filter((one) => one !== undefined && one.family === 'IPv4' && !one.internal).map((one) => one?.address as string)
    const reached = await whileServing(reactSite(), async (port) => Promise.all(['127.0.0.1', ...others].map(async (host) => `${host} ${String(await answers(host, port))}`)))
    expect(reached).toEqual(['127.0.0.1 true', ...others.map((host) => `${host} false`)])
  })

  holds(`${at(blockOf('text', 'What start and build tell you', 'Node and Electron support'))} \`start\` prints the support report of the four calls, byte for byte`, async () => {
    const { text } = await startOutput(reportSite())
    expect(blockAfter(text, 'Node and Electron support')).toBe(blockOf('text', 'What start and build tell you', 'Node and Electron support').body)
  })
})

describe('the thirteen permissions', () => {
  const table = tableOf('Permission')

  holds(`${at(table)} are thirteen, and the ones this suite has a fixture for`, () => {
    expect(table.rows.map((row) => code(row[0]))).toEqual(Object.keys(PERMISSIONS))
  })

  holds(`${at(table)} are written as capabilities the manifest schema accepts`, () => {
    for (const row of table.rows) {
      const value = JSON.parse(code(row[1])) as unknown
      expect(schemaIssues({ capabilities: atPath(code(row[0]), value) }), code(row[0])).toEqual([])
    }
  })

  for (const [index, row] of table.rows.entries()) {
    const name = code(row[0])
    const fixture = PERMISSIONS[name]
    holds(`${rowAt(table, index)} ${name} is detected as the table says (${row[3] ?? ''}), in the shape it is written`, async () => {
      if (fixture === undefined) throw new Error(`no fixture for ${name}`)
      const found = await detected(plainSite(fixture.code, fixture.script))
      const wanted = fixture.value === undefined ? undefined : atPath(name, fixture.value)
      if (wanted === undefined) {
        expect(found.capabilities, `${fixture.control ?? 'a control'} is detected, so detection ran`).toHaveProperty(fixture.control ?? '')
        expect(found.capabilities, name).not.toHaveProperty(name.split('.')[0] as string)
      } else {
        expect(found.capabilities, name).toMatchObject(wanted)
        expect(fits(atPath(name, fixture.value), atPath(name, JSON.parse(code(row[1])) as unknown)), `${name} written as the table has it`).toBe(true)
      }
      if (fixture.hidden !== undefined) expect((await detected(plainSite(fixture.hidden))).capabilities, `${name} with values not in the code`).not.toMatchObject(wanted ?? {})
    })
  }

  /** A server and a socket on `host` (none when `null`) and `port`, the shapes of the Detected column of a listen and of a bind. */
  const REACH: readonly (readonly [string, (host: string | null, port: string) => string])[] = [
    ['net.tcp.listen', (host, port) => `import http from 'node:http'\nhttp.createServer(() => undefined).listen(${port}${host === null ? '' : `, ${JSON.stringify(host)}`})\n`],
    ['net.udp.bind', (host, port) => `import dgram from 'node:dgram'\ndgram.createSocket('udp4').bind(${port}${host === null ? '' : `, ${JSON.stringify(host)}`})\n`]
  ]
  for (const [name, site] of REACH) {
    const row = table.rows.findIndex((candidate) => code(candidate[0]) === name)
    holds(`${rowAt(table, row)} ${name} is declared under local for 127.0.0.1, localhost and ::1, under network for no host, 0.0.0.0 and ::, and a port 0, or none, as 49152-65535 under the key of its host`, async () => {
      const found = async (host: string | null, port: string): Promise<unknown> => (await detected(plainSite(site(host, port)))).capabilities
      for (const host of ['127.0.0.1', 'localhost', '::1']) expect(await found(host, '8080'), `${name} on ${host}`).toMatchObject(atPath(name, { local: ['8080'] }))
      for (const host of [null, '0.0.0.0', '::']) expect(await found(host, '8080'), `${name} on ${String(host)}`).toMatchObject(atPath(name, { network: ['8080'] }))
      expect(await found('127.0.0.1', '0'), `${name} on 127.0.0.1, port 0`).toMatchObject(atPath(name, { local: ['49152-65535'] }))
      expect(await found(null, '0'), `${name} on no host, port 0`).toMatchObject(atPath(name, { network: ['49152-65535'] }))
    })
  }

  const udp = table.rows.findIndex((row) => code(row[0]) === 'net.udp.bind')
  holds(`${rowAt(table, udp)} a socket that sends and is never bound counts as bound to no address on port 0: net.udp.bind.network 49152-65535, and none when the code binds that socket`, async () => {
    const sends = "dgram.createSocket('udp4').send('x', 6881, 'router.example.com')\n"
    const sent = await detected(plainSite(`import dgram from 'node:dgram'\n${sends}`))
    expect(sent.capabilities).toMatchObject(atPath('net.udp.bind', { network: ['49152-65535'] }))
    const bound = await detected(plainSite("import dgram from 'node:dgram'\nconst socket = dgram.createSocket('udp4')\nsocket.bind(6881, '127.0.0.1')\nsocket.send('x', 6881, 'router.example.com')\n"))
    expect(bound.capabilities).toMatchObject(atPath('net.udp.bind', { local: ['6881'] }))
    expect(bound.rows.map((row) => row.permission)).not.toContain('net.udp.bind.network')
  })

  const https = table.rows.findIndex((row) => code(row[0]) === 'net.https.connect')
  holds(`${rowAt(table, https)} net.https.connect: net.fetch and the fetch of a session declare the host an https address writes, and warn at the line of one that is not in the code`, async () => {
    const written = await detected(plainSite("import { net, session } from 'electron'\nawait net.fetch('https://api.example.com/v1')\nawait session.fromPartition('persist:x').fetch('https://feeds.example.com:8443/')\n"))
    expect(written.capabilities).toMatchObject(atPath('net.https.connect', ['api.example.com:443', 'feeds.example.com:8443']))
    expect(written.warnings).toEqual([])
    const hidden = await detected(plainSite("import { net } from 'electron'\nawait net.fetch(process.argv[2])\n"))
    expect(hidden.capabilities).not.toHaveProperty('net')
    expect(hidden.warnings).toMatchObject([{ kind: 'host', file: 'main.js', line: 2 }])
  })

  holds(`${rowAt(table, https)} net.https.connect: the images, videos and fonts a page loads come from the hosts listed: the page's policy builds img-src, media-src and font-src from them, and check warns of one whose server they leave out, and of none that a sub-domain wildcard names`, () => {
    expect(directivesOfReach()).toEqual(['img-src', 'media-src', 'font-src'])
    expect(mediaLeftOut()).toEqual(['fonts.example.net:443', 'img.example.com:443', 'rr3.example.com:443'])
    expect([mediaLeftOut('*.example.com:443'), mediaLeftOut('*.example.com:443', 'fonts.example.net:443')]).toEqual([['fonts.example.net:443'], []])
  })

  const tcp = table.rows.findIndex((row) => code(row[0]) === 'net.tcp.connect')
  holds(`${rowAt(table, tcp)} net.tcp.connect: net.fetch of an http address declares its host and port, 80 where the address names none`, async () => {
    const found = await detected(plainSite("import { net } from 'electron'\nawait net.fetch('http://updates.example.org/check')\nawait net.fetch('http://updates.example.org:8080/check')\n"))
    expect(found.capabilities).toMatchObject(atPath('net.tcp.connect', ['updates.example.org:80', 'updates.example.org:8080']))
    expect(found.capabilities).not.toHaveProperty('net.https')
  })

  const fs = table.rows.findIndex((row) => code(row[0]) === 'fs')
  holds(`${rowAt(table, fs)} quotaBytes is never detected: a site that writes 512 MiB gets fs with nothing in it, and the warning that a size is yours to set`, async () => {
    const quota = CANNOT_SEE.find((fixture) => fixture.kind === 'quota')
    const found = await detected(plainSite(quota?.code ?? ''))
    expect(found.capabilities).toHaveProperty('fs')
    expect((found.capabilities as Record<string, unknown>)['fs']).toEqual({})
    expect(found.warnings.map((warning) => warning.kind)).toContain('quota')
  })
})

describe('a network pattern', () => {
  const span = (text: string) => page.inlineCode.find((candidate) => candidate.text === text) ?? tableOf('Permission')
  const issues = (capabilities: Record<string, unknown>): string[] => schemaIssues({ capabilities })
  const connect = (...patterns: string[]): Record<string, unknown> => ({ net: { https: { connect: patterns } } })
  const listen = (reach: string, ...ports: string[]): Record<string, unknown> => ({ net: { tcp: { listen: { [reach]: ports } } } })

  holds(`${at(span('*.example.com'))} the host is a name, an address, * or *. before a domain, and the manifest schema takes each; a * anywhere else, and *. before a public suffix, an address or a name of one label, are problems of build and start, at the line of orivon.json`, async () => {
    expect(issues(connect('api.example.com:443', '93.184.216.34:443', '*:443', '*.example.com:443', '*.a.b.example.com:*'))).toEqual([])
    const refused = ['a.*.example.com:443', '*example.com:443', '**.example.com:443', '*.co.uk:443', '*.github.io:443', '*.93.184.216.34:443', '*.localhost:443']
    expect(await problemsOfHosts(['*.example.com:443', ...refused])).toEqual(Array(2).fill(refused.map((_, index) => `${String(index + 6)} ${String(index + 1)}`)))
  })

  holds(`${at(span('6660-6699'))} the port is one number, a range, or *, and the manifest schema takes each`, () => {
    expect(issues(connect('irc.libera.chat:6697', 'irc.libera.chat:6660-6699', 'irc.libera.chat:*'))).toEqual([])
  })

  holds(`${where(/^- \*\*A wildcard has limits/)} a wildcard never reaches a reserved port such as mail, DNS or IRC: a server the code connects to on one stays in the manifest beside a wildcard of orivon.json, and a pattern that writes the port, or names the host and the port, is what reaches it`, async () => {
    const held = async (pattern: string): Promise<unknown> => (await manifestOf({ ...plainSite("import net from 'node:net'\nnet.connect(6667, 'irc.libera.chat')\n"), 'orivon.json': JSON.stringify({ framework: 'html', capabilities: { net: { tcp: { connect: [pattern] } } } }) })).manifest.capabilities
    for (const pattern of ['*:*', '*:6660-6699', '*.libera.chat:*']) expect(await held(pattern), pattern).toEqual({ net: { tcp: { connect: [pattern, 'irc.libera.chat:6667'] } } })
    for (const pattern of ['*:6667', 'irc.libera.chat:6667']) expect(await held(pattern), pattern).toEqual({ net: { tcp: { connect: [pattern] } } })
    expect(await held('*:6697'), 'a port that is not the one the code connects to').toEqual({ net: { tcp: { connect: ['*:6697', 'irc.libera.chat:6667'] } } })
  })

  holds(`${where(/^- \*\*The port\*\* is one number/)} a listen or a bind takes a port or a range, never *: the contract of the manifest's BindScopes rejects "*" for net.tcp.listen and net.udp.bind, and the SDK refuses it as well: build and start stop with a problem that names orivon.json, the line and the ports to write instead (the manifest schema takes it)`, async () => {
    const text = readFileSync(join(REPO_ROOT, 'packages/contracts/src/manifest-net.ts'), 'utf8').replace(/^\s*(?:\/\*\*|\*\/|\*)\s?/gm, '').replace(/\s+/g, ' ')
    expect(text).toContain('Each list follows `TcpCapability.connect`\'s existing port rules: `"*"` is REJECTED, a declared range is required')
    expect(text).toMatch(/readonly listen\?: BindScopes/)
    expect(text).toMatch(/readonly bind\?: BindScopes/)
    expect(issues(listen('local', '8080', '6660-6699'))).toEqual([])
    const star = '{\n  "framework": "html",\n  "capabilities": {\n    "net": {\n      "tcp": { "listen": { "local": ["*"] } },\n      "udp": { "bind": { "network": ["8080", "*"] } }\n    }\n  }\n}\n'
    const dir = writeFolder(plainSite('', 'main.js', { 'orivon.json': star }))
    for (const argv of [['build'], ['start']]) {
      const run = await runCli(dir, argv)
      expect(run.code, argv.join(' ')).toBe(1)
      expect(run.lines.filter((line) => line.startsWith('problem '))).toEqual([
        `problem orivon.json:5: ${words.bindPortWildcard('capabilities.net.tcp.listen.local[0]', 'listen')}`,
        `problem orivon.json:6: ${words.bindPortWildcard('capabilities.net.udp.bind.network[1]', 'bind')}`
      ])
    }
  })

  holds(`${where(/^- \*\*A server listens on this device or on every interface/)} a server on an address that is neither this device nor every interface cannot listen in Orivon, and detection warns, naming the host and the keys to use`, async () => {
    const found = await detected(plainSite("import http from 'node:http'\nhttp.createServer(() => undefined).listen(8080, '192.168.1.5')\n"))
    expect(found.warnings.map((warning) => warning.text)).toEqual([words.warnOneHost('192.168.1.5', 'net.tcp.listen', '8080')])
    expect(found.capabilities).toEqual({})
  })

  holds(`${at(span('127.0.0.1:6697'))} an address is named as host:port, and the manifest schema takes it`, () => {
    expect(issues(connect('127.0.0.1:6697'))).toEqual([])
  })

  holds(`${at(span('local'))} a server listens under local or under network, and the manifest schema takes each`, () => {
    expect(issues(listen('local', '1024', '8080'))).toEqual([])
    expect(issues(listen('network', '8080'))).toEqual([])
  })

  holds(`${where(/^- \*\*A server on every interface asks for `network`/)} a server on a host read from a setting is declared as local, with a warning that names network`, async () => {
    const found = await detected(plainSite(CANNOT_SEE.find((fixture) => fixture.kind === 'network-reach')?.code ?? ''))
    expect(found.capabilities).toMatchObject(atPath('net.tcp.listen', { local: ['8080'] }))
    expect(found.warnings.find((warning) => warning.kind === 'network-reach')?.text).toContain('net.tcp.listen.network')
  })
})

describe('what detection cannot see', () => {
  const table = tableOf('In your code')

  holds(`${at(table)} are six, in the order this suite's fixtures have them`, () => {
    expect(table.rows.length).toBe(CANNOT_SEE.length)
  })

  for (const [index, row] of table.rows.entries()) {
    const fixture = CANNOT_SEE[index]
    holds(`${rowAt(table, index)} ${row[0] ?? ''}: detection warns with the kind '${fixture?.kind ?? ''}' and names the line`, async () => {
      if (fixture === undefined) throw new Error('no fixture')
      const found = await detected(plainSite(fixture.code, 'main.js', fixture.extra))
      const warning = found.warnings.find((candidate) => candidate.kind === fixture.kind)
      expect(warning, fixture.kind).toMatchObject({ file: 'main.js', line: expect.any(Number) })
    })
  }

  const meets = where(/^When `start` or `build` meets one of these, it warns and names the line/)
  for (const [index, row] of table.rows.entries()) {
    const fixture = CANNOT_SEE[index]
    holds(`${meets} ${row[0] ?? ''}: \`start\` and \`build\` each print the warning, with its file and line`, async () => {
      if (fixture === undefined) throw new Error('no fixture')
      const files = plainSite(fixture.code, 'main.js', fixture.extra)
      const found = (await detected(files)).warnings.find((candidate) => candidate.kind === fixture.kind)
      if (found === undefined) throw new Error(`detection gives no warning of the kind ${fixture.kind}`)
      const line = words.findingLine(warning(`${found.file}:${String(found.line)}`, found.text))
      const [started, built] = await Promise.all([startOutput(files), runCli(writeFolder(files), ['build'])])
      expect(started.lines, 'start').toContain(line)
      expect(built.lines, 'build').toContain(line)
    })
  }

  const returned = where(/A `fetch` of what a function of the same file returns is read where every `return` writes an address/)
  holds(`${returned} a fetch of what a function of the same file returns is read where every return writes an address: its host is declared, and nothing is warned`, async () => {
    const found = await detected(plainSite("const FEED = 'https://news.example.org/feed.json'\nasync function feedUrl () { return FEED }\nawait fetch(await feedUrl())\n"))
    expect(found.capabilities).toMatchObject(atPath('net.https.connect', ['news.example.org:443']))
    expect(found.warnings).toEqual([])
  })

  holds(`${returned} a fetch of what a function of the same file returns is warned about where a return does not write an address: \`start\` and \`build\` each print the warning with its file and line`, async () => {
    const files = plainSite("const feed = () => localStorage.getItem('feed')\nawait fetch(feed())\n")
    const found = (await detected(files)).warnings.find((candidate) => candidate.kind === 'host')
    if (found === undefined) throw new Error('detection gives no warning of the kind host')
    expect(found).toMatchObject({ file: 'main.js', line: 2 })
    const line = words.findingLine(warning(`${found.file}:${String(found.line)}`, found.text))
    const [started, built] = await Promise.all([startOutput(files), runCli(writeFolder(files), ['build'])])
    expect(started.lines, 'start').toContain(line)
    expect(built.lines, 'build').toContain(line)
  })
})

/** A React component that keeps a file, connects to a server and runs one: three permissions, each at its line. */
const COMPONENT = "import net from 'node:net'\nimport fs from 'node:fs'\nimport http from 'node:http'\n\nexport default function App() {\n  fs.existsSync('note.txt')\n  net.connect(6667, 'irc.libera.chat')\n  http.createServer(() => undefined).listen(8080, '127.0.0.1')\n  return null\n}\n"

describe('adding permissions and turning detection off', () => {
  const site = (config: string): Record<string, string> => ({ ...plainSite("import net from 'node:net'\nimport fs from 'node:fs'\nimport http from 'node:http'\nfs.existsSync('a')\nnet.connect(6667, 'irc.libera.chat')\nhttp.createServer(() => undefined).listen(8080, '127.0.0.1')\n"), 'orivon.json': config })
  const added = blockOf('json', 'Add permissions yourself', '{')
  const off = blockOf('json', 'Turn detection off', '{')

  const held = async (config: object): Promise<unknown> => (await manifestOf(site(JSON.stringify({ framework: 'html', ...config })))).manifest.capabilities

  holds(`${where(/^orivon-sdk merges this file with what it detects/)} a list of the file adds to the detected one, and any other value of the file, its quota, is the manifest's as written`, async () => {
    expect((await manifestOf(site(added.body))).manifest.capabilities).toEqual({ net: { tcp: { connect: ['*:6697', 'irc.libera.chat:6667'], listen: { local: ['8080'] } } }, fs: { quotaBytes: 1073741824 } })
  })

  holds(`${where(/^orivon-sdk merges this file with what it detects/)} a host or a port the list already covers is not added twice: a pattern names the hosts it covers and a range the ports it holds`, async () => {
    const list = { net: { tcp: { connect: ['*:6667'], listen: { local: ['8000-8100'] } } } }
    expect(await held({ capabilities: list })).toEqual({ ...list, fs: {} })
  })

  holds(`${where(/^A list in your file never removes what detection finds/)} a list of the file never removes what detection finds, and with detectPermissions false the manifest holds the file's list alone`, async () => {
    const list = { net: { tcp: { connect: ['*:6697'] } } }
    expect(await held({ capabilities: list })).toMatchObject({ net: { tcp: { connect: ['*:6697', 'irc.libera.chat:6667'] } } })
    expect(await held({ detectPermissions: false, capabilities: list })).toEqual(list)
  })

  holds(`${at(off)} with detectPermissions false the manifest holds what the file declares, and each detected use it does not declare is a warning with its line`, async () => {
    const project = projectOf(writeFolder(site(off.body)))
    const { manifest, problems } = composeManifest(project, await detect(project))
    expect(manifest.capabilities).toEqual({})
    expect(problems.filter((finding) => finding.level === 'warning').map((finding) => finding.file)).toEqual(expect.arrayContaining([expect.stringMatching(/^main\.js:\d+$/)]))
  })

  holds(`${where(/^The manifest then holds exactly what `orivon.json` declares\. `start` and `build` still warn/)} with detectPermissions false the Permissions block lists the declarations of orivon.json alone, and a use the file does not declare is a warning`, async () => {
    const files = { ...plainSite("import net from 'node:net'\nnet.connect(6667, 'irc.libera.chat')\n"), 'orivon.json': JSON.stringify({ framework: 'html', detectPermissions: false, capabilities: { fs: {} } }) }
    const [started, built] = await Promise.all([startOutput(files), runCli(writeFolder(files), ['build'])])
    for (const [command, text] of [['start', started.text], ['build', built.text]] as const) {
      const block = blockAfter(text, 'Permissions').split('\n').slice(1).map((line) => line.trim().split(/\s{2,}/)[0] ?? '')
      expect(block.filter((line) => line !== '' && !/^\d/.test(line)), command).toEqual(['fs'])
      expect(text, command).toMatch(/warning main\.js:2: .*net\.tcp\.connect/)
    }
  })

  holds(`${where(/^orivon-sdk merges this file with what it detects, and `start` and `build` print the result/)} \`start\` and \`build\` print the merged result: each permission of the manifest, the file's at orivon.json and the detected ones at the line of the code`, async () => {
    const files = site(added.body)
    const [started, built] = await Promise.all([startOutput(files), runCli(writeFolder(files), ['build'])])
    for (const [command, text] of [['start', started.text], ['build', built.text]] as const) {
      const block = blockAfter(text, 'Permissions').split('\n').slice(1).map((line) => line.trim().split(/\s{2,}/))
      const place = (cells: string[]): string => `${cells[0] ?? ''} ${(cells.at(-1) ?? '').replace(/^orivon\.json:\d+$/, 'orivon.json')}`
      expect(block.filter(([name]) => name?.startsWith('net.tcp.connect ')).map(place), `${command}: the connections`).toEqual(['net.tcp.connect irc.libera.chat:6667 main.js:5', 'net.tcp.connect *:6697 orivon.json'])
      expect(block.some(([name]) => name?.startsWith('net.tcp.listen.local 8080')), `${command}: the detected server`).toBe(true)
      expect(block.some(([name]) => /^fs\b.*(?:1073741824|1 GiB)/.test(name ?? '')), `${command}: the file's fs with its quota`).toBe(true)
    }
  })

  holds(`${where(/^The manifest then holds exactly what `orivon.json` declares\. `start` and `build` still warn/)} with detection off, \`start\` and \`build\` still warn of each use the file does not declare, with its line`, withShim('aliases', async () => {
    const files = { ...reactProject(COMPONENT), 'orivon.json': off.body }
    const rows = (await detect(projectOf(writeFolderWithVite(files)))).rows
    const wanted = rows.map((row) => words.findingLine(warning(`${row.file}:${String(row.line)}`, words.composeNotDeclared(row.permission, row.value))))
    expect(rows.map((row) => row.permission)).toEqual(['fs', 'net.tcp.connect', 'net.tcp.listen.local'])
    const [started, built] = await Promise.all([startOutput(files, writeFolderWithVite), runCli(writeFolderWithVite(files), ['build'])])
    expect(started.lines, 'start').toEqual(expect.arrayContaining(wanted))
    expect(built.lines, 'build').toEqual(expect.arrayContaining(wanted))
  }))
})

describe('what init, start and build do', () => {
  const heading = (text: string) => page.headings.find((candidate) => candidate.text === text) ?? tableOf('Field')
  const firstApp = page.fences.find((fence) => fence.variant?.example === 'FirstApp' && fence.variant.framework === 'react')?.body ?? ''
  const react = (): Record<string, string> => ({ ...plainSite("import './App.tsx'\n", 'src/main.ts'), 'src/App.tsx': firstApp, 'package.json': JSON.stringify({ name: 'acme-shop', version: '1.0.0', dependencies: { react: '19.0.0', 'react-dom': '19.0.0' } }), 'orivon.json': '{}' })

  holds(`${at(heading('Your first Web3site'))} \`start\` already knows your framework from \`init\`: init writes it to orivon.json`, async () => {
    const dir = await initIn(['--yes'])
    expect(JSON.parse(treeOf(dir)['orivon.json'] ?? 'null')).toEqual({ framework: 'react' })
    const loaded = loadProject(dir)
    expect(loaded.findings).toEqual([])
    expect(makingOf(loaded.project as Project)?.maker).toBe('vite')
  })

  holds(`${where(/Put this in <AppFile \/>/)} after \`init\` the file the picker names is there, in each framework and each language: the example's file, with a TypeScript name as the JavaScript project has it`, async () => {
    const picked = page.fences.filter((fence) => fence.variant?.example === 'FirstApp').flatMap((fence) => {
      const variant = fence.variant
      if (variant === null) return []
      return (variant.lang === null ? ['ts', 'js'] : [variant.lang]).map((lang) => `${variant.framework} ${lang} ${lang === 'js' ? variant.file.replace(/\.ts(x?)$/, '.js$1') : variant.file}`)
    })
    expect(picked).toEqual(['react ts src/App.tsx', 'react js src/App.jsx', 'next ts app/page.tsx', 'next js app/page.jsx', 'vue ts src/App.vue', 'vue js src/App.vue', 'svelte ts src/App.svelte', 'svelte js src/App.svelte'])
    for (const entry of picked) {
      const [framework = '', lang = '', file = ''] = entry.split(' ')
      expect(Object.keys(treeOf(await initIn(['--yes', '--framework', framework, '--lang', lang]))), entry).toContain(file)
    }
  })

  holds(`${at(heading('Permissions'))} \`start\` serves the manifest it works out at /.well-known/orivon.json`, async () => {
    const answer = await servedAt(react(), '/.well-known/orivon.json')
    expect(answer.status).toBe(200)
    expect(JSON.parse(answer.text)).toMatchObject({ capabilities: { net: { tcp: { listen: { local: ['8080'] } } } } })
  })

  holds(`${at(heading('Permissions'))} Orivon reads the manifest before any of your code runs: the page \`start\` serves for the first example names the manifest and waits for the grant ahead of every script of the site`, async () => {
    const answer = await servedAt(react(), '/')
    expect(answer.status).toBe(200)
    const tags = [...answer.text.matchAll(/<(?:script|link)\b[^>]*>/g)].map((found) => found[0])
    const link = tags.findIndex((tag) => tag.startsWith('<link rel="orivon-manifest"'))
    const gate = tags.findIndex((tag) => /^<script src="[^"]*orivon-gate\/gate\.js"[^>]* data-wait="grant"/.test(tag))
    const own = tags.map((tag, index) => ({ tag, index })).filter(({ tag }) => tag.startsWith('<script') && !/orivon-gate\/|orivon-start\/wait\//.test(tag))
    expect(link, 'the link Orivon finds the manifest by').toBeGreaterThan(-1)
    expect(gate, 'the tag that holds the page in Orivon until the person has answered').toBeGreaterThan(link)
    expect(own.length).toBeGreaterThan(0)
    for (const script of own) expect(script.index, script.tag).toBeGreaterThan(gate)
  })

  holds(`${where(/^The scripts it bundles itself, such as an Electron app's main process, are minified/)} the scripts \`build\` bundles itself are minified, a stack trace in one still names its functions and points to a column of one long line, and \`start\` leaves them readable`, async () => {
    const files = plainSite([
      "import path from 'node:path'",
      "function readRecord (name) { return parseRow(path.join('rows', name)) }",
      "function parseRow (text) { throw new Error('bad row ' + text) }",
      'export const failure = () => { try { readRecord(\'a\') } catch (error) { return error.stack } }',
      ''
    ].join('\n'))
    const dir = writeFolder(files)
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    const dist = treeOf(join(dir, 'dist'))
    const [name] = Object.keys(dist).filter((file) => /^main\.[0-9a-f]{8}\.js$/.test(file))
    const built = dist[name ?? 'none'] ?? ''
    expect(name, 'the page script is bundled').toBeDefined()
    expect(built, 'no comment names a module').not.toContain('// main.js')
    expect(built.trimEnd().split('\n').length, 'a few long lines').toBeLessThan(10)
    const folder = writeFolder({ 'package.json': '{ "type": "module" }\n', [name ?? 'none']: built })
    const { failure } = await importBuilt(join(folder, name ?? 'none')) as { failure: () => string }
    expect(failure()).toMatch(/at parseRow [\s\S]*at readRecord /)
    expect(failure()).toMatch(/main\.[0-9a-f]{8}\.js:1:\d+/)
    const served = await whileServing(files, async (port) => await (await fetch(`http://127.0.0.1:${String(port)}/${/src="\.?\/?(main\.[0-9a-f]{8}\.js)"/.exec(await (await fetch(`http://127.0.0.1:${String(port)}/`)).text())?.[1] ?? 'none'}`)).text())
    expect(served, 'start writes the bundle readable, a comment above each module that names its file').toContain('// main.js')
  })

  holds(`${at(heading('Your first Web3site'))} \`build\` compiles the site into dist, with the permissions manifest and the hash tree of its files`, withShim('aliases', async () => {
    const dir = writeFolderWithVite(reactProject(firstApp))
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    const dist = treeOf(join(dir, 'dist'))
    const files = Object.keys(dist)
    const [manifestFile, treeFile] = ['.well-known/orivon.json', '.well-known/orivon-ddoc.json']
    expect(files).toEqual(expect.arrayContaining(['index.html', manifestFile, treeFile]))
    expect(files.filter((file) => /\.tsx?$/.test(file)), 'no source is left uncompiled').toEqual([])
    expect(files.some((file) => file.endsWith('.js') && dist[file]?.includes('.listen(8080') === true), 'the example is compiled into a script').toBe(true)
    const manifest = JSON.parse(dist[manifestFile] ?? 'null') as { capabilities: unknown, assets: string[] }
    expect(manifest.capabilities).toEqual({ net: { tcp: { listen: { local: ['8080'] } } } })
    expect([...manifest.assets].sort()).toEqual(files.filter((file) => !['index.html', manifestFile, treeFile].includes(file)).sort())
    const tree = JSON.parse(dist[treeFile] ?? 'null') as { bundleHash: string, leaves: Record<string, string> }
    expect(tree.bundleHash).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(Object.keys(tree.leaves).sort()).toEqual(files.filter((file) => file !== treeFile).map((file) => `/${file}`).sort())
  }))

  const fewest = page.inlineCode.find((code) => code.text === 'dist/' && code.heading === 'Your first Web3site')
  holds(`${fewest === undefined ? heading('Your first Web3site').file : at(fewest)} \`build\` writes as few files as possible: a page whose script imports a Node module and a file of its own ships one script, the bundle, and not the files it was made from`, async () => {
    const dir = writeFolder({
      ...plainSite("import { join } from 'node:path'\nimport { label } from './label.js'\ndocument.title = label(join('a', 'b'))\n"),
      'label.js': 'export const label = (text) => `Notes: ${text}`\n'
    })
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    expect(Object.keys(treeOf(join(dir, 'dist'))).filter((path) => path.endsWith('.js') && !path.startsWith('orivon-gate/'))).toEqual([expect.stringMatching(/^main\.[0-9a-f]{8}\.js$/)])
  })
})

describe('preview', () => {
  holds(`${where(/^`orivon-sdk preview` serves `dist\/`/)} preview serves dist/ as Orivon answers an installed site and prints the address to open in Orivon: a file as build wrote it, and the first page for a path that is no file`, async () => {
    const dir = writeFolder(plainSite('document.title = "notes"\n'))
    const built = await runCli(dir, ['build'])
    expect(built.code, built.text).toBe(0)
    const entry = readFileSync(join(dir, 'dist/index.html'), 'utf8')
    await whilePreviewing(dir, async (port, printed) => {
      const address = `http://127.0.0.1:${String(port)}`
      expect(printed).toContain(`Serving dist at ${address}`)
      expect(printed).toContain(words.previewOpen)
      expect(await getAs(port, '/index.html')).toEqual({ status: 200, text: entry })
      expect(await getAs(port, '/notes/42', NAVIGATION)).toEqual({ status: 200, text: entry })
    })
  })
})

describe('Node in your components', () => {
  const line = where(/can import a Node module directly: `fs`, `net`, `http`, `child_process`/)
  const IMPORTS = "import fs from 'node:fs'\nimport net from 'node:net'\nimport http from 'node:http'\nimport { spawn } from 'node:child_process'"
  const USES = "  fs.existsSync('note.txt')\n  net.connect(6667, 'irc.libera.chat')\n  http.createServer(() => undefined).listen(8080, '127.0.0.1')\n  spawn('convert', ['in.png', 'out.webp'])"
  const COMPONENTS: Readonly<Record<string, { file: string, text: string }>> = {
    react: { file: 'src/App.tsx', text: `${IMPORTS}\n\nexport default function App() {\n${USES}\n  return <p>ready</p>\n}\n` },
    next: { file: 'app/page.tsx', text: `'use client'\n\n${IMPORTS}\n\nexport default function Page() {\n${USES}\n  return <p>ready</p>\n}\n` },
    vue: { file: 'src/App.vue', text: `<script setup lang="ts">\n${IMPORTS}\n\nfunction run() {\n${USES}\n}\nrun()\n</script>\n\n<template><p>ready</p></template>\n` },
    svelte: { file: 'src/App.svelte', text: `<script lang="ts">\n${IMPORTS}\n\nfunction run() {\n${USES}\n}\nrun()\n</script>\n\n<p>ready</p>\n` }
  }

  holds(`${line} a component imports fs, net, http and child_process directly, in each of the four frameworks: detection reads each one in the component, and the Vite plugin sends each to the shim`, withShim('aliases', async () => {
    for (const [framework, { file, text }] of Object.entries(COMPONENTS)) {
      const found = await detect(projectOf(templateWith(framework, null, file, text)))
      expect([...new Set(found.uses.filter((use) => use.file === file).map((use) => use.module.replace(/^node:/, '')))].sort(), framework).toEqual(['child_process', 'fs', 'http', 'net'])
    }
    const plugin = orivon({ shim: shimRoot() })
    for (const specifier of ['fs', 'net', 'http', 'child_process'].flatMap((name) => [name, `node:${name}`])) {
      expect(plugin.resolveId.call(undefined, specifier, '/site/src/App.tsx', {}), specifier).toContain(shimRoot())
    }
  }))

  holds(`${line} the React component that imports the four builds through Vite, with no import of a Node module left in what it ships`, withShim('aliases', async () => {
    const dir = writeFolderWithVite(reactProject(COMPONENTS['react']?.text ?? ''))
    const run = await runCli(dir, ['build'], undefined, 60_000)
    expect(run.code, run.text).toBe(0)
    const scripts = Object.entries(treeOf(join(dir, 'dist'))).filter(([path]) => path.endsWith('.js'))
    expect(scripts.some(([, text]) => text.includes('in.png')), 'the component is in a script').toBe(true)
    expect(scripts.flatMap(([path, text]) => builtInsLoaded(text).map((name) => `${path} ${name}`))).toEqual([])
  }))
})

describe('init --desktop', () => {
  const command = page.inlineCode.find((span) => span.text === 'npx orivon-sdk init --desktop')
  if (command === undefined) throw new Error('web3sites.mdx has no `npx orivon-sdk init --desktop`')
  const settings = page.links.find((link) => link.target === '#node-in-your-components' && link.line === command.line + 1)
  if (settings === undefined) throw new Error('web3sites.mdx has no sentence about the build settings under the one that names init --desktop')

  /** `init --desktop --yes` in the page's own folder, as `npm install orivon-sdk` leaves it; the files it wrote. */
  async function written (): Promise<Record<string, string>> {
    const dir = await initIn(['--desktop', '--yes'])
    const loaded = loadProject(dir)
    expect(loaded.findings).toEqual([])
    expect(makingOf(loaded.project as Project)?.maker, 'in Orivon the project is made as an Electron app is').toBe('electron')
    return treeOf(dir)
  }

  holds(`${at(command)} \`init --desktop\` makes the Web3site a desktop app as well: a main file Electron starts, the script that runs it, electron pinned, and the same main file in orivon.json`, async () => {
    const tree = await written()
    const pkg = JSON.parse(tree['package.json'] ?? 'null') as { main: string, scripts: Record<string, string>, devDependencies: Record<string, string> }
    expect(pkg.main).toBe('main.cjs')
    expect(tree['main.cjs']).toMatch(/new BrowserWindow\(/)
    expect(tree['main.cjs']).toMatch(/nodeIntegration: true,\n\s+contextIsolation: false/)
    expect(pkg.scripts['desktop']).toBe('electron .')
    expect(pkg.devDependencies['electron']).toMatch(/^\d+\.\d+\.\d+$/)
    expect(JSON.parse(tree['orivon.json'] ?? 'null')).toEqual({ framework: 'react', electron: { main: 'main.cjs', page: 'dist/index.html', build: 'npm run desktop:build', start: 'npm run desktop:dev' } })
    // Still the Web3site the first section of the page wrote: its files are there, the two commands unchanged.
    expect(Object.keys(tree)).toEqual(expect.arrayContaining(['index.html', 'src/App.tsx', 'src/main.tsx', 'vite.config.ts']))
    expect(pkg.scripts).toMatchObject({ start: 'orivon-sdk start', build: 'orivon-sdk build' })
  })

  holds(`${at(settings)} it writes the build settings, with which each module the Node in your components example imports is asked for when the page runs, by the name the component wrote, in each framework`, async () => {
    const tree = await written()
    expect((JSON.parse(tree['package.json'] ?? 'null') as { scripts: Record<string, string> }).scripts['desktop:build']).toBe('vite build --config vite.desktop.config.ts')
    expect(tree['vite.desktop.config.ts']).toContain("import config from './vite.config.ts'")
    expect(tree['vite.desktop.config.ts']).toContain("base: './'")
    expect(tree['vite.desktop.config.ts']).toContain('plugins: [orivon({ desktop: true })]')
    const plugin = orivon({ shim: shimRoot(), desktop: true })
    const examples = page.fences.filter((fence) => fence.variant?.example === 'NodeModules' && fence.variant.framework !== 'next')
    expect(examples.map((fence) => fence.variant?.framework)).toEqual(expect.arrayContaining(['react', 'vue', 'svelte']))
    for (const fence of examples) {
      const imports = [...fence.body.matchAll(/^\s*import (?:(\w+)|\{([^}]+)\}) from '(node:[^']+)'/gm)]
      expect(imports.map((found) => found[3]), at(fence)).toEqual(['node:http', 'node:fs/promises'])
      for (const [, whole, names, specifier] of imports) {
        const id = plugin.resolveId.call(undefined, specifier as string, '/site/src/App.tsx', {})
        expect(id, `${at(fence)} ${specifier as string}`).toMatch(/^\0/)
        const text = plugin.load?.call(undefined, id as string) ?? ''
        expect(text, at(fence)).toContain(`load(${JSON.stringify(specifier)})`)
        if (whole !== undefined) expect(text, at(fence)).toMatch(/^export default /m)
        for (const name of (names ?? '').split(',').map((one) => one.trim()).filter((one) => one !== '')) expect(text, `${at(fence)} ${name}`).toContain(`export const ${name} = `)
      }
    }
  })

  holds(`${where(/^`note.txt` is written to a folder on the person's computer that belongs to your site alone/)} the example saves note.txt by a relative path, and in the desktop app the main file makes the folder Electron keeps for the app the working folder, so it lands in a folder of the app's own`, async () => {
    const fences = page.fences.filter((fence) => fence.variant?.example === 'NodeModules')
    expect(fences.length).toBeGreaterThan(0)
    for (const fence of fences) expect(fence.body, at(fence)).toContain("writeFile('note.txt'")
    const main = treeOf(await initIn(['--desktop', '--yes']))['main.cjs'] ?? ''
    expect(main).toMatch(/const home = app\.getPath\('userData'\)\n\s+fs\.mkdirSync\(home, \{ recursive: true \}\)\n\s+process\.chdir\(home\)/)
  })

  holds(`${where(/^\*\*Note:\*\* If you are planning to make your React, Vue or Svelte Web3site also available as a Desktop App/)} the note is for a React, Vue or Svelte Web3site: init --desktop writes the shell for each of the three, and refuses a Next.js one by name and writes nothing`, async () => {
    for (const framework of ['react', 'vue', 'svelte']) {
      const tree = treeOf(await initIn(['--desktop', '--yes', '--framework', framework]))
      expect(Object.keys(tree), framework).toEqual(expect.arrayContaining(['main.cjs', 'vite.desktop.config.ts']))
    }
    const dir = writeFolder({ 'package.json': JSON.stringify({ dependencies: { 'orivon-sdk': '^0.0.0' } }), 'package-lock.json': '{}\n' })
    const run = await runCli(dir, ['init', '--desktop', '--framework', 'next', '--yes'])
    expect(run.code, run.text).toBe(2)
    expect(run.text).toContain('Next.js')
    expect(Object.keys(treeOf(dir))).not.toContain('main.cjs')
  })
})

describe('the manifest metadata', () => {
  const table = tableOf('Field')
  const SAMPLES: Readonly<Record<string, unknown>> = { name: 'Acme shop', version: '2.0.0', domain: 'freetube.orivonstack.eth', consentGranularity: 'per-capability', crossOriginIsolated: true }

  /** The keys of the table that are the SDK's own, with a value that is not the one left out. */
  const SDK_SAMPLES: Readonly<Record<string, boolean>> = { identifyAsElectron: false, keepSourceMaps: true }

  holds(`${at(table)} the keys the table lists are the manifest's, and ${Object.keys(SDK_SAMPLES).join(' and ')}`, () => {
    const fields = table.rows.map((row) => code(row[0]))
    expect(fields).toEqual([...Object.keys(SAMPLES), ...Object.keys(SDK_SAMPLES)])
    expect(manifestKeys()).toEqual(expect.arrayContaining(Object.keys(SAMPLES)))
    for (const key of Object.keys(SDK_SAMPLES)) expect(manifestKeys()).not.toContain(key)
  })

  for (const [index, row] of table.rows.entries()) {
    const key = code(row[0])
    holds(`${rowAt(table, index)} ${key} is set in orivon.json and reaches ${key in SDK_SAMPLES ? 'the SDK settings, never the manifest' : 'the manifest'}`, () => {
      const value = key in SDK_SAMPLES ? SDK_SAMPLES[key] : SAMPLES[key]
      const made = composed({ 'orivon.json': JSON.stringify({ [key]: value }), 'package.json': '{ "name": "acme-shop", "version": "1.0.0" }\n' })
      if (key in SDK_SAMPLES) {
        expect(made.project.settings[key as 'identifyAsElectron' | 'keepSourceMaps']).toBe(value)
        expect(made.manifest).not.toHaveProperty(key)
      } else {
        expect((made.manifest as unknown as Record<string, unknown>)[key]).toEqual(value)
      }
      expect(made.problems.filter((finding) => finding.level === 'problem')).toEqual([])
    })
  }

  const maps = table.rows.findIndex((row) => code(row[0]) === 'keepSourceMaps')
  const MAP = JSON.stringify({ version: 3, file: 'app.js', sources: ['app.ts'], sourcesContent: ['export {}\n'], names: [], mappings: 'AAAA' })
  const SCRIPT = 'document.title = "built"\n//# sourceMappingURL=app.js.map\n'
  /** The committed project built from an output written by hand: a page, a script that names its map, and the map, with the key `more` sets. */
  async function builtWithMaps (more: Record<string, unknown>): Promise<{ root: string, text: string }> {
    const root = builtCopy()
    mkdirSync(join(root, 'build/assets'), { recursive: true })
    writeFileSync(join(root, 'build/index.html'), '<!doctype html>\n<html><head><title>Built</title><script src="./assets/app.js"></script></head><body></body></html>\n')
    writeFileSync(join(root, 'build/assets/app.js'), SCRIPT)
    writeFileSync(join(root, 'build/assets/app.js.map'), MAP)
    projectFile(root, more)
    const run = await runCli(root, ['build', '--no-run'])
    expect(run.code, run.text).toBe(0)
    return { root, text: run.text }
  }

  holds(`${rowAt(table, maps)} keepSourceMaps left out: build ships no source map, says how many it left out, and a script keeps the line that names its map`, async () => {
    const { root, text } = await builtWithMaps({})
    expect(Object.keys(treeOf(root)).filter((path) => path.startsWith('dist/') && path.endsWith('.map'))).toEqual([])
    expect(treeOf(root)['dist/assets/app.js']).toBe(SCRIPT)
    expect(text).toContain('1 source map')
    expect(text).toContain('keepSourceMaps')
  })

  holds(`${rowAt(table, maps)} keepSourceMaps true ships the source maps the site's own build wrote, and says nothing of them`, async () => {
    const { root, text } = await builtWithMaps({ keepSourceMaps: true })
    expect(treeOf(root)['dist/assets/app.js.map']).toBe(MAP)
    expect(text).not.toContain('source map')
  })

  holds(`${at(table)} what is left out comes from package.json`, () => {
    const made = composed({ 'package.json': '{ "name": "acme-shop", "version": "1.2.3" }\n' })
    expect(made.manifest).toMatchObject({ name: 'acme-shop', version: '1.2.3' })
  })
})

describe('what start and build tell you', () => {
  const table = tableOf('Level')

  holds(`${at(table)} the four levels are names of the support table's statuses`, async () => {
    const data = await supportData()
    const labels = data.statuses.map((status) => status.label)
    expect(table.rows.map((row) => row[0])).toEqual(['Unsupported', 'Partial', 'Different', 'Security'])
    expect(labels).toEqual(expect.arrayContaining(table.rows.map((row) => row[0] as string)))
  })

  reportMemberRows(at(blockOf('text', 'What start and build tell you', 'Node and Electron support')), blockOf('text', 'What start and build tell you', 'Node and Electron support').body, new Set())

  holds(`${where(/and list the ones to look at:$/)} the report lists only the functions to look at: \`start\` and \`build\` leave out a call the table has at Full, and print the page's block as it is`, async () => {
    const path = (await tableFromData()).modules.find((module) => module.runtime === 'node' && module.name === 'path')
    expect(path?.rows.find((row) => row.members.includes('join'))?.level, 'path.join in the table the page shows').toBe('full')
    const files = reportSite()
    files['src/main.ts'] = `import { join } from 'node:path'\ndocument.title = join('a', 'b')\n${files['src/main.ts'] ?? ''}`
    const block = blockOf('text', 'What start and build tell you', 'Node and Electron support').body
    const [started, built] = await Promise.all([startOutput(files), runCli(writeFolder(files), ['build'])])
    expect(blockAfter(started.text, 'Node and Electron support'), 'start').toBe(block)
    expect(blockAfter(built.text, 'Node and Electron support'), 'build').toBe(block)
  })

  holds(`${at(table)} the packages you import are checked too: a call inside node_modules is named with the file and line of the package`, async () => {
    const files = {
      ...plainSite("import 'pkg'\n", 'src/main.ts'),
      'package.json': JSON.stringify({ name: 'acme-shop', version: '1.0.0', dependencies: { pkg: '1.0.0' } }),
      'node_modules/pkg/package.json': JSON.stringify({ name: 'pkg', version: '1.0.0', main: 'index.js' }),
      'node_modules/pkg/index.js': "const { net } = require('electron')\nnet.request('https://example.com/items')\n"
    }
    const { text } = await startOutput(files)
    expect(blockAfter(text, 'Node and Electron support')).toMatch(/✕ unsupported +electron\.net\.request +node_modules\/pkg\/index\.js:2\b/)
  })

  holds(`${where(/^Your own code is listed in full/)} \`start\` and \`build\` print every line of your own code and of every function that does not work at all, one line for the rest of each package as the page shows it, and every line with \`--full\``, async () => {
    const example = page.inlineCode.find((span) => /^ws: /.test(span.text))
    if (example === undefined) throw new Error('web3sites.mdx shows no line for a package')
    await expectDefaultThenFull(example.text)
  })

  holds(`${at(table)} the report never stops a build: build ends with exit 0 over code that calls an unsupported function, and prints the report`, async () => {
    const dir = writeFolder(plainSite("import { net } from 'electron'\nnet.request('https://example.com/items')\n"))
    const built = await runCli(dir, ['build'])
    expect(built.code).toBe(0)
    expect(built.text).toContain('Node and Electron support')
    expect(built.text).toContain('✕ unsupported')
  })
})

describe('the sections the page links to', () => {
  holds('every link to a section of a page of the build section names a heading that exists', async () => {
    expect(await brokenLinks(page)).toEqual([])
  })
})

describe('the examples', () => {
  const FS = "from 'node:fs/promises'"
  const LISTEN = '.listen(8080'
  const EXPECTED: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
    FirstApp: [['net.tcp.listen.local 8080', LISTEN]],
    NodeModules: [['fs', FS], ['net.tcp.listen.local 8080', LISTEN]],
    ElectronModules: []
  }
  const variants = page.fences.filter((fence) => fence.variant !== null)

  holds(`${at(variants[0] ?? tableOf('Field'))} are three examples of six variants each: React, Next, and Vue and Svelte in TypeScript and JavaScript`, () => {
    for (const example of Object.keys(EXPECTED)) {
      expect(variants.filter((fence) => fence.variant?.example === example).map((fence) => `${fence.variant?.framework}/${fence.variant?.lang ?? 'ts'}:${fence.variant?.file}`)).toEqual(['react/ts:src/App.tsx', 'next/ts:app/page.tsx', 'vue/ts:src/App.vue', 'vue/js:src/App.vue', 'svelte/ts:src/App.svelte', 'svelte/js:src/App.svelte'])
    }
  })

  /** The framework templates `init` can write today, as `<framework>/<language>`. */
  const TEMPLATES_BUILT = new Set(['react/ts', 'vue/ts', 'vue/js', 'svelte/ts', 'svelte/js', 'next/ts', 'next/js'])
  /** The frameworks whose files detection reads where the framework starts: a detection row holds once its template is written too. */
  const DETECTION_READS = new Set(['react', 'vue', 'svelte', 'next'])
  for (const fence of variants) {
    const variant = fence.variant
    if (variant === null) continue
    const name = `${variant.example} ${variant.framework}/${variant.lang ?? 'ts'}`
    const wanted = (EXPECTED[variant.example] ?? []).map(([permission, needle]) => `${permission} ${variant.file}:${String(fence.body.split('\n').findIndex((line) => line.includes(needle)) + 1)}`)
    // The templates that exist: the rows of the others stay expected to fail until their template is written.
    const mark = TEMPLATES_BUILT.has(`${variant.framework}/${variant.lang ?? 'ts'}`) ? holds : fails
    const detectionMark = mark === holds && DETECTION_READS.has(variant.framework) ? holds : fails
    detectionMark(`${at(fence)} ${name} written to ${variant.file} of its template: detection finds ${wanted.length === 0 ? 'no permission' : 'each permission at its line'}`, async () => {
      const found = await detect(projectOf(templateWith(variant.framework, variant.lang, variant.file, fence.body)))
      expect(found.uses.filter((use) => use.file === variant.file).length, `detection reads ${variant.file}, which imports a Node or Electron module`).toBeGreaterThan(0)
      expect(found.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)).toEqual(wanted)
    })
    mark(`${at(fence)} ${name} written to ${variant.file} of its template: it compiles`, async () => {
      const dir = templateWith(variant.framework, variant.lang, variant.file, fence.body)
      expect(await compilerIssues(dir, variant.file, fence.body)).toEqual([])
    })
  }

  /** A text of each example that only its own code holds, so a script of what the build ships holds it when the example was compiled into it. */
  const MARKS: Readonly<Record<string, string>> = { FirstApp: 'Hello from my Web3site', NodeModules: 'note.txt', ElectronModules: 'openFile' }
  /** What a build of an example in its template shipped: the build ended well, no source is left uncompiled, the example is in a script, and no script imports a Node module or electron. */
  const shipsTheExample = (built: { code: number | null, text: string, files: Record<string, string> }, example: string): void => {
    expect(built.code, built.text).toBe(0)
    const files = Object.keys(built.files)
    expect(files).toContain('index.html')
    expect(files.filter((file) => /\.(?:tsx?|jsx|vue|svelte)$/.test(file)), 'no source is left uncompiled').toEqual([])
    const scripts = files.filter((file) => file.endsWith('.js'))
    expect(scripts.some((file) => built.files[file]?.includes(MARKS[example] ?? '') === true), 'the example is compiled into a script').toBe(true)
    expect(scripts.flatMap((file) => builtInsLoaded(built.files[file] ?? '').map((name) => `${file} ${name}`)), 'no script loads a Node module or electron itself').toEqual([])
  }

  // Each variant built and type-checked in its template with what the template installs, which a unit test cannot: these rows run
  // where ORIVON_SDK_FIXTURE_MODULES names a node_modules that holds it, and are skipped elsewhere.
  for (const fence of variants) {
    const variant = fence.variant
    if (variant === null) continue
    const name = `${variant.example} ${variant.framework}/${variant.lang ?? 'ts'}`
    holds(`${at(fence)} ${name} written to ${variant.file} of its template: it builds`, withPackages(templateNeeds(variant.framework, false), async () => {
      shipsTheExample(await builtTemplate(variant.framework, variant.lang, variant.file, fence.body), variant.example)
    }), 300_000)
    if ((variant.lang ?? 'ts') === 'ts') {
      holds(`${at(fence)} ${name} written to ${variant.file} of its template: it type-checks`, withPackages(templateNeeds(variant.framework, true), async () => {
        expect(await checkedTemplate(variant.framework, variant.lang, variant.file, fence.body)).toBeUndefined()
      }), 300_000)
    }
    if (variant.lang === null) {
      // React and Next have one variant, shown in the JavaScript project under the file's JavaScript name: its code is JavaScript too.
      const file = variant.file.replace(/\.ts(x?)$/, '.js$1')
      holds(`${at(fence)} ${variant.example} ${variant.framework}/js written to ${file} of the JavaScript template: it is JavaScript the compiler parses`, async () => {
        expect(await compilerIssues(templateWith(variant.framework, 'js', file, fence.body), file, fence.body)).toEqual([])
      })
      holds(`${at(fence)} ${variant.example} ${variant.framework}/js written to ${file} of the JavaScript template: it builds`, withPackages(templateNeeds(variant.framework, false), async () => {
        shipsTheExample(await builtTemplate(variant.framework, 'js', file, fence.body), variant.example)
      }), 300_000)
    }
  }

  const svelte = variants.filter((fence) => fence.variant?.framework === 'svelte' && fence.variant.example === 'FirstApp')
  holds(`${svelte.map((fence) => at(fence)).join(', ')} the Svelte templates are Svelte 5, whose $state the Svelte examples use in both languages`, () => {
    expect(svelte.map((fence) => `${fence.variant?.lang ?? ''} ${String(fence.body.includes('$state('))}`)).toEqual(['ts true', 'js true'])
    for (const language of [null, 'js']) {
      const manifest = JSON.parse(readFileSync(join(templateDir('svelte', language), 'package.json'), 'utf8')) as { devDependencies: Record<string, string> }
      expect(manifest.devDependencies['svelte'], `the Svelte template in ${language ?? 'ts'}`).toMatch(/^5\./)
    }
  })

  holds(`${at(blockOf('text', 'Permissions', 'Permissions'))} the React example's permissions are the lines the page prints: fs at src/App.tsx:3 and net.tcp.listen.local 8080 at src/App.tsx:14`, async () => {
    const react = variants.find((fence) => fence.variant?.example === 'NodeModules' && fence.variant.framework === 'react')
    const found = await detect(projectOf(templateWith('react', null, 'src/App.tsx', react?.body ?? '')))
    expect(found.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)).toEqual(['fs src/App.tsx:3', 'net.tcp.listen.local 8080 src/App.tsx:14'])
  })
})
