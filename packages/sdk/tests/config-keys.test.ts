// The keys of `orivon-sdk.json` that describe a site made by a build command: `build`, `dev`, `manifest` and `gate`, and the
// one function that answers which folder is the site.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULTS, devPortOf, gateOf, parseConfig, siteDirOf, siteNameOf } from '../src/config.ts'
import type { Config } from '../src/config.ts'
import * as words from '../src/words.ts'

const only = (project: Record<string, unknown>): string[] => parseConfig(JSON.stringify({ sdk: 1, ...project })).findings.map((finding) => finding.what)
const read = (project: Record<string, unknown>): Config | undefined => parseConfig(JSON.stringify({ sdk: 1, ...project })).config
const BUILD = { command: 'vite build', output: 'dist' }
const DEV = { command: 'vite', url: 'http://localhost:5173', port: 4780 }

describe('the build key', () => {
  it('holds the command and the folder it writes, and is kept as written', () => {
    expect(read({ build: BUILD })).toEqual({ sdk: 1, site: 'site', out: 'out', build: BUILD })
    expect(read({ build: { command: 'next build', output: 'web/out-next' }, out: 'pack' })?.build).toEqual({ command: 'next build', output: 'web/out-next' })
  })

  it('is an object that names both fields and no other', () => {
    expect(only({ build: 'vite build' })).toEqual([words.configObject('build', 'vite build')])
    expect(only({ build: {} })).toEqual([words.required('build.command'), words.required('build.output')])
    expect(only({ build: { command: 'x', output: 'dist', watch: true } })).toEqual([words.configExtraKey('build', 'watch')])
    expect(only({ build: { command: '', output: 'dist' } })).toEqual([words.configText('build.command', '')])
    expect(only({ build: { command: 4, output: 'dist' } })).toEqual([words.configText('build.command', 4)])
  })

  it('writes its output to a folder inside the project, as site and out are', () => {
    expect(only({ build: { command: 'x', output: '/dist' } })).toEqual([words.configFolder('build.output', '/dist', 'not an absolute path')])
    expect(only({ build: { command: 'x', output: '../dist' } })).toEqual([words.configFolder('build.output', '../dist', 'with no ".." or empty part')])
    expect(only({ build: { command: 'x', output: '' } })).toEqual([words.configFolder('build.output', '', 'not empty text')])
    expect(only({ build: { command: 'x', output: 7 } })).toEqual([words.configFolder('build.output', 7, 'not empty text')])
  })

  it('never writes its output to out or inside it, whatever the case, and never to node_modules', () => {
    expect(only({ build: { command: 'x', output: 'out' } })).toEqual([words.configOutputInOut('out', 'out')])
    expect(only({ build: { command: 'x', output: 'out/web' } })).toEqual([words.configOutputInOut('out/web', 'out')])
    expect(only({ build: { command: 'x', output: 'OUT' } })).toEqual([words.configOutputInOut('OUT', 'out')])
    expect(only({ build: { command: 'x', output: 'pack/web' }, out: 'pack' })).toEqual([words.configOutputInOut('pack/web', 'pack')])
    expect(only({ build: { command: 'x', output: 'node_modules' } })).toEqual([words.configOutputNodeModules('node_modules')])
    expect(only({ build: { command: 'x', output: 'web/node_modules/.cache' } })).toEqual([words.configOutputNodeModules('web/node_modules/.cache')])
  })

  it('never has out inside the folder the build writes, whatever the case, because the copy would be copied into itself', () => {
    expect(only({ build: { command: 'x', output: 'dist' }, out: 'dist/pack' })).toEqual([words.configOutInOutput('dist/pack', 'dist')])
    expect(only({ build: { command: 'x', output: 'Dist' }, out: 'dist/pack/deep' })).toEqual([words.configOutInOutput('dist/pack/deep', 'Dist')])
    expect(only({ build: { command: 'x', output: '.output/public' }, out: '.output/public/pack' })).toEqual([words.configOutInOutput('.output/public/pack', '.output/public')])
    expect(words.configOutInOutput('dist/pack', 'dist')).toBe('out "dist/pack" is inside build.output "dist": the copy of the output would be copied into itself, so set out to a folder beside the output')
  })

  it('takes a folder beside out, or one that only starts with the same letters', () => {
    expect(only({ build: { command: 'x', output: 'output' } })).toEqual([])
    expect(only({ build: { command: 'x', output: 'dist' }, out: 'dist-pack' })).toEqual([])
    expect(only({ build: { command: 'x', output: 'dist' }, out: 'pack' })).toEqual([])
    expect(only({ build: { command: 'x', output: '.output/public' } })).toEqual([])
  })

  it('is not compared with out when out is itself refused', () => {
    expect(only({ build: BUILD, out: '../out' })).toEqual([words.configFolder('out', '../out', 'with no ".." or empty part')])
  })
})

describe('site beside build', () => {
  it('is a problem in one sentence that says which of the two to keep, with out as the project names it', () => {
    expect(only({ build: BUILD, site: 'web' })).toEqual([words.configSiteWithBuild('out')])
    expect(only({ build: BUILD, site: 'site', out: 'pack' })).toEqual([words.configSiteWithBuild('pack')])
    expect(words.configSiteWithBuild('pack')).toBe('site and build are both set, and each says where the site folder is (with build it is pack/site): remove site to keep build, or remove build to keep site')
  })

  it('is said when build is wrong too, and not when only one of the two is there', () => {
    expect(only({ build: 3, site: 'web' })).toEqual([words.configObject('build', 3), words.configSiteWithBuild('out')])
    expect(only({ build: BUILD })).toEqual([])
    expect(only({ site: 'web' })).toEqual([])
  })
})

describe('the dev key', () => {
  it('holds the command, the address the dev server answers at and the port orivon-sdk dev serves on, and is kept as written', () => {
    expect(read({ dev: DEV })?.dev).toEqual(DEV)
    expect(read({ dev: { command: 'next dev', url: 'http://127.0.0.1:3000/app', port: 4790 } })?.dev).toEqual({ command: 'next dev', url: 'http://127.0.0.1:3000/app', port: 4790 })
    expect(read({ dev: { command: 'x', url: 'http://[::1]:8080', port: 4790 } })?.dev?.url).toBe('http://[::1]:8080')
  })

  it('is an object that names its three fields and no other, and needs only the command and the address', () => {
    expect(only({ dev: [] })).toEqual([words.configObject('dev', [])])
    expect(only({ dev: {} })).toEqual([words.required('dev.command'), words.required('dev.url')])
    expect(only({ dev: { ...DEV, host: 'x' } })).toEqual([words.configExtraKey('dev', 'host')])
    expect(only({ dev: { ...DEV, command: '' } })).toEqual([words.configText('dev.command', '')])
  })

  it.each([
    ['an https address', 'https://localhost:5173'],
    ['a host on the internet', 'http://example.com:5173'],
    ['a host that only starts with localhost', 'http://localhost.example.com:5173'],
    ['an address that is every interface', 'http://0.0.0.0:5173'],
    ['an address with a password', 'http://user:secret@localhost:5173'],
    ['a host and port with no scheme', 'localhost:5173'],
    ['an address that does not parse', 'http://'],
    ['text with no address in it', 'not an address']
  ])('refuses %s as the address', (_name, url) => {
    expect(only({ dev: { ...DEV, url } })).toEqual([words.configDevUrl(url)])
  })

  it('refuses an address that is not text', () => {
    expect(only({ dev: { ...DEV, url: 5173 } })).toEqual([words.configDevUrl(5173)])
  })

  it.each([1024, 4780, 65535])('takes port %s', (port) => {
    expect(only({ dev: { ...DEV, port } })).toEqual([])
  })

  it.each([0, 80, 1023, 65536, 5173.5, -1, '5173', null])('refuses port %j', (port) => {
    expect(only({ dev: { ...DEV, port } })).toEqual([words.configDevPort(port)])
  })

  it('leaves a port out as written and takes 4780 for it when the project is asked', () => {
    const dev = read({ dev: { command: 'vite', url: 'http://localhost:5173' } })?.dev
    expect(dev).toEqual({ command: 'vite', url: 'http://localhost:5173' })
    expect(DEFAULTS.devPort).toBe(4780)
    expect(devPortOf(read({ dev: { command: 'vite', url: 'http://localhost:5173' } }) as Config)).toBe(4780)
    expect(devPortOf(read({ dev: DEV }) as Config)).toBe(4780)
    expect(devPortOf(read({ dev: { ...DEV, port: 4790 } }) as Config)).toBe(4790)
    expect(devPortOf(read({}) as Config)).toBe(4780)
  })

  it('refuses the dev server\'s own port as the port orivon-sdk dev serves on, written or left to the default', () => {
    expect(only({ dev: { ...DEV, port: 5173 } })).toEqual([words.configDevPortClash(5173)])
    expect(only({ dev: { ...DEV, url: 'http://127.0.0.1:3000/app', port: 3000 } })).toEqual([words.configDevPortClash(3000)])
    expect(only({ dev: { command: 'x', url: 'http://[::1]:4780' } })).toEqual([words.configDevPortClash(4780)])
    expect(only({ dev: { command: 'x', url: 'http://localhost:4790', port: 4780 } })).toEqual([])
    expect(read({ dev: { ...DEV, url: 'http://localhost:4780', port: 4780 } })?.dev).toBeUndefined()
  })

  it('has no clash when the address names no port, and says a port that is no number only once', () => {
    expect(only({ dev: { command: 'x', url: 'http://localhost' } })).toEqual([])
    expect(only({ dev: { command: 'x', url: 'http://localhost', port: 1024 } })).toEqual([])
    expect(only({ dev: { ...DEV, port: 'x' } })).toEqual([words.configDevPort('x')])
  })
})

describe('the manifest key', () => {
  it('names the developer\'s manifest source as a path inside the project, and is kept as written', () => {
    expect(read({ manifest: 'src/orivon.json' })?.manifest).toBe('src/orivon.json')
    expect(read({ build: BUILD, manifest: 'orivon.json' })?.manifest).toBe('orivon.json')
    expect(DEFAULTS.manifest).toBe('orivon.json')
  })

  it('refuses a path outside the project, an empty one and a value that is not text', () => {
    expect(only({ manifest: '/etc/orivon.json' })).toEqual([words.configFilePath('manifest', '/etc/orivon.json', 'not an absolute path')])
    expect(only({ manifest: '../orivon.json' })).toEqual([words.configFilePath('manifest', '../orivon.json', 'with no ".." or empty part')])
    expect(only({ manifest: '' })).toEqual([words.configFilePath('manifest', '', 'not empty text')])
    expect(only({ manifest: 3 })).toEqual([words.configFilePath('manifest', 3, 'not empty text')])
  })
})

describe('the gate key', () => {
  it.each(['page', 'card', 'off'])('takes %s', (gate) => {
    expect(read({ build: BUILD, gate })?.gate).toBe(gate)
    expect(DEFAULTS.gate).toBe('page')
  })

  it('refuses any other value, and says the three there are', () => {
    expect(only({ gate: 'both' })).toEqual([words.mustBeOneOf('gate', ['page', 'card', 'off'], 'both')])
    expect(only({ gate: true })).toEqual([words.mustBeOneOf('gate', ['page', 'card', 'off'], true)])
    expect(words.mustBeOneOf('gate', ['page', 'card', 'off'], 'both')).toBe('gate must be "page", "card" or "off", got "both"')
  })
})

describe('the gate key as an object', () => {
  it('may hold the mode, the address and the mount, each of them optional, and is kept as written', () => {
    for (const gate of [{}, { mode: 'card' }, { address: 'mysite.eth' }, { mount: '/repo' }, { mode: 'off', address: 'ipfs://bafy', mount: '/a/b' }]) {
      expect(read({ build: BUILD, gate })?.gate).toEqual(gate)
    }
  })

  it('refuses a member it does not know, by name, and a mode that is not one of the three', () => {
    expect(only({ build: BUILD, gate: { mode: 'page', colour: 'red' } })).toEqual([words.configExtraKey('gate', 'colour')])
    expect(only({ build: BUILD, gate: { mode: 'both' } })).toEqual([words.mustBeOneOf('gate.mode', ['page', 'card', 'off'], 'both')])
    expect(only({ build: BUILD, gate: { mode: 2 } })).toEqual([words.mustBeOneOf('gate.mode', ['page', 'card', 'off'], 2)])
    expect(only({ build: BUILD, gate: [] })).toEqual([words.mustBeOneOf('gate', ['page', 'card', 'off'], [])])
    expect(only({ build: BUILD, gate: null })).toEqual([words.mustBeOneOf('gate', ['page', 'card', 'off'], null)])
  })

  it('wants text where it names an address or a mount, and refuses what the visitor page itself would refuse', () => {
    expect(only({ build: BUILD, gate: { address: '' } })).toEqual([words.configText('gate.address', '')])
    expect(only({ build: BUILD, gate: { address: 4 } })).toEqual([words.configText('gate.address', 4)])
    expect(only({ build: BUILD, gate: { mount: '' } })).toEqual([words.configText('gate.mount', '')])
    expect(only({ build: BUILD, gate: { address: 'mysite.com' } })).toEqual([words.configGateAddress('mysite.com')])
    expect(only({ build: BUILD, gate: { address: 'a"b&c.eth' } })).toEqual([words.configGateAddress('a"b&c.eth')])
    expect(only({ build: BUILD, gate: { address: 'mysite.eth/page' } })).toEqual([words.configGateAddress('mysite.eth/page')])
    expect(only({ build: BUILD, gate: { mount: 'repo' } })).toEqual([words.configGateMount('repo')])
    expect(only({ build: BUILD, gate: { mount: '/re?po' } })).toEqual([words.configGateMount('/re?po')])
    expect(only({ build: BUILD, gate: { mode: 'x', address: 'bad', mount: 'bad' } })).toEqual([words.mustBeOneOf('gate.mode', ['page', 'card', 'off'], 'x'), words.configGateAddress('bad'), words.configGateMount('bad')])
  })

  it('names the address and the mount in the sentence, so a developer sees which value was refused', () => {
    expect(words.configGateAddress('mysite.com')).toBe('gate.address must be a .eth name, ipfs://<name> or ipns://<name>, with nothing after the name, since the visitor page hands it to Orivon: got "mysite.com"')
    expect(words.configGateMount('repo')).toBe('gate.mount must be the path the site is served under on an ordinary host: it starts with "/" and holds no "?" or "#", such as "/repo", got "repo"')
  })
})

describe('what the gate settings come to', () => {
  const config = (gate?: unknown): Config => read({ build: BUILD, ...(gate === undefined ? {} : { gate }) }) as Config

  it('is the mode page, with no address and no mount, when the project says nothing', () => {
    expect(gateOf(config())).toEqual({ mode: 'page' })
  })

  it('is the word, when the project writes a bare word, and the members when it writes an object, the mode page where it names none', () => {
    expect(gateOf(config('card'))).toEqual({ mode: 'card' })
    expect(gateOf(config('off'))).toEqual({ mode: 'off' })
    expect(gateOf(config({ address: 'mysite.eth' }))).toEqual({ mode: 'page', address: 'mysite.eth' })
    expect(gateOf(config({ mode: 'card', address: 'mysite.eth', mount: '/repo' }))).toEqual({ mode: 'card', address: 'mysite.eth', mount: '/repo' })
  })
})

describe('a project with none of the new keys', () => {
  it('is read as it always was, with no new field filled in, and still refuses an unknown key by name', () => {
    expect(read({})).toEqual({ sdk: 1, site: 'site', out: 'out' })
    expect(read({ site: 'web', out: 'pack' })).toEqual({ sdk: 1, site: 'web', out: 'pack' })
    expect(only({ builds: {} })).toEqual([words.configExtraKey('', 'builds')])
    expect(only({ sdk: 2, build: BUILD })).toEqual([words.configSdk(2)])
  })

  it('may keep manifest, gate and dev without build: they are read and checked, and used by nothing', () => {
    expect(read({ manifest: 'm.json', gate: 'off', dev: DEV })).toEqual({ sdk: 1, site: 'site', out: 'out', manifest: 'm.json', gate: 'off', dev: DEV })
  })
})

describe('siteDirOf', () => {
  const config = (more: Partial<Config> = {}): Config => ({ sdk: 1, site: 'site', out: 'out', ...more })

  it('is the site folder the project names, inside the project, when there is no build', () => {
    expect(siteDirOf('/project', config())).toBe(join('/project', 'site'))
    expect(siteDirOf('/project', config({ site: 'web/public' }))).toBe(join('/project', 'web', 'public'))
  })

  it('is the folder named site inside out when there is a build, whatever site is', () => {
    expect(siteDirOf('/project', config({ build: BUILD }))).toBe(join('/project', 'out', 'site'))
    expect(siteDirOf('/project', config({ build: BUILD, out: 'dist/pack' }))).toBe(join('/project', 'dist', 'pack', 'site'))
    expect(siteDirOf('/project', config({ build: BUILD, site: 'ignored' }))).toBe(join('/project', 'out', 'site'))
  })

  it('answers the same for a parsed project as for a literal one', () => {
    const plain = read({ site: 'web' }) as Config
    const built = read({ build: BUILD, out: 'pack' }) as Config
    expect(siteDirOf('/p', plain)).toBe(join('/p', 'web'))
    expect(siteDirOf('/p', built)).toBe(join('/p', 'pack', 'site'))
  })
})

describe('siteNameOf', () => {
  const config = (more: Partial<Config> = {}): Config => ({ sdk: 1, site: 'site', out: 'out', ...more })

  it('is the folder as a developer types it from the project: the one site names, or out/site when a build makes it', () => {
    expect(siteNameOf(config())).toBe('site')
    expect(siteNameOf(config({ site: 'web/public' }))).toBe('web/public')
    expect(siteNameOf(config({ build: BUILD }))).toBe('out/site')
    expect(siteNameOf(config({ build: BUILD, out: 'dist/pack', site: 'ignored' }))).toBe('dist/pack/site')
  })

  it('names the folder siteDirOf gives, from the project folder', () => {
    for (const one of [config(), config({ site: 'web' }), config({ build: BUILD }), config({ build: BUILD, out: 'dist/pack' })]) expect(siteDirOf('/p', one)).toBe(join('/p', ...siteNameOf(one).split('/')))
  })
})
