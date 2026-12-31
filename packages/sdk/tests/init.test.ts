import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { parseArgs } from '../src/args.ts'
import { initProject, spec } from '../src/commands/init.ts'
import { RUNTIME_COPY, countFiles, listTemplates, readTemplate } from '../src/scaffold.ts'
import { main } from '../src/main.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { writeFiles } from './bundle-fixtures.ts'
import type { Ran } from './bundle-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const NO_ENV = { PATH: '/nonexistent' }
const BASE = ['init', 'my-names', '--template', 'name-resolution']

interface Asked {
  ran: Ran
  questions: string[]
}

/** One command line with a person at the keyboard who gives `answers` in turn; the input ends after the last. */
async function asking (cwd: string, argv: string[], answers: string[]): Promise<Asked> {
  const out: string[] = []
  const err: string[] = []
  const questions: string[] = []
  const queue = [...answers]
  const code = await main(argv, { cwd, env: NO_ENV, out: (line) => out.push(line), err: (line) => err.push(line), ask: async (question) => { questions.push(question); return queue.shift() } })
  return { ran: { code, out, err }, questions }
}

async function plain (cwd: string, ...argv: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const code = await main(argv, { cwd, env: NO_ENV, out: (line) => out.push(line), err: (line) => err.push(line) })
  return { code, out, err }
}

const manifestOf = (root: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, 'site', '.well-known', 'orivon.json'), 'utf8')) as Record<string, unknown>

describe('init with the defaults', () => {
  it('writes the project, declares its bundle and prints the next three commands', async () => {
    const cwd = temporary()
    const ran = await plain(cwd, ...BASE)
    expect(ran.err).toEqual([])
    expect(ran.code).toBe(0)
    expect(ran.out[0]).toBe(words.initWrote('my-names', 'name-resolution', 14))
    expect(countFiles(join(cwd, 'my-names'))).toBe(14)
    expect(ran.out.slice(1, 3)).toEqual([words.hashWrote('site/.well-known/orivon.json'), words.hashWrote('site/.well-known/orivon-ddoc.json')])
    expect(ran.out.slice(1, 3).map((line) => existsSync(join(cwd, 'my-names', line.replace(/^wrote /, ''))))).toEqual([true, true])
    expect(ran.out[3]).toMatch(/^Bundle sha256:[0-9a-f]{64} · 6 files · \d+ bytes$/)
    expect(ran.out.slice(4)).toEqual(words.initNext('my-names'))
    expect(words.initNext('my-names')).toEqual(['Next, in my-names:', '  orivon-sdk check', '  orivon-sdk test', '  orivon-sdk dev'])
  })

  it('fills the answers into the project and keeps the files that test the template out of it', async () => {
    const cwd = temporary()
    await plain(cwd, ...BASE)
    const root = join(cwd, 'my-names')
    expect(manifestOf(root)).toMatchObject({ id: 'com.acme.my-names', name: 'Acme names', integrations: [{ namespaces: ['.acme'], codes: ['NAMES_0_3'], name: 'Acme names' }] })
    expect(readFileSync(join(root, 'site', 'resolver.js'), 'utf8')).toContain('  NAMES_0_3: {')
    expect(readFileSync(join(root, 'site', 'names.js'), 'utf8')).toContain("export const NAMESPACE = '.acme'")
    expect(readFileSync(join(root, 'orivon.json'), 'utf8')).toContain('"title": "Acme names"')
    expect(readFileSync(join(root, 'test', 'resolver.test.ts'), 'utf8')).toContain("'shop.acme'")
    for (const text of ['site/names.js', 'README.md', 'test/resolver.test.ts', 'orivon.json']) expect(readFileSync(join(root, text), 'utf8')).not.toContain('{{')
    for (const gone of ['template.json', 'smoke.test.ts']) expect(existsSync(join(root, gone))).toBe(false)
  })

  it('copies the page runtime in beside the site, byte for byte', async () => {
    const cwd = temporary()
    await plain(cwd, ...BASE)
    expect(readFileSync(join(cwd, 'my-names', 'site', 'vendor', 'orivon-integration.js'), 'utf8')).toBe(readFileSync(RUNTIME_COPY, 'utf8'))
  })

  it('leaves a project that check, test, hash --check and pack all accept, and doctor finds its runtime the SDK\'s own', async () => {
    const cwd = temporary()
    await plain(cwd, ...BASE)
    const root = join(cwd, 'my-names')
    expect((await plain(root, 'check')).out.slice(-2, -1)).toEqual([words.summary(1, ['name-resolution'], ['NAMES_0_3'], 0, 0)])
    const tested = await plain(root, 'test')
    expect(tested.code, tested.out.join('\n')).toBe(0)
    expect(tested.out[0]).toBe(words.testCodeLine('names', 'NAMES_0_3', 1, 1))
    expect((await plain(root, 'hash', '--check')).code).toBe(0)
    expect((await plain(root, 'pack')).code).toBe(0)
    expect((await plain(root, 'doctor')).out.some((line) => line.includes(words.doctorRuntimeSame('site/vendor/orivon-integration.js')))).toBe(true)
  })

  it('writes into a folder that exists and is empty, and into a path of folders that do not exist yet', async () => {
    const cwd = temporary()
    mkdirSync(join(cwd, 'empty'))
    expect((await plain(cwd, 'init', 'empty', '--template', 'name-resolution')).code).toBe(0)
    expect((await plain(cwd, 'init', 'a/b/c', '--template=name-resolution')).code).toBe(0)
    expect(existsSync(join(cwd, 'a', 'b', 'c', 'orivon.json'))).toBe(true)
  })
})

describe('init into a folder a repository was just made in', () => {
  it('writes into a folder that holds only what git init and a placeholder leave, and counts none of it as the project', async () => {
    const empty = await plain(temporary(), ...BASE)
    for (const left of [['.git/'], ['.git/', '.gitattributes'], ['.git'], ['.keep'], ['.gitkeep', '.git/']]) {
      const cwd = temporary()
      const folder = join(cwd, 'my-names')
      mkdirSync(folder)
      for (const name of left) {
        if (name.endsWith('/')) writeFiles(join(folder, name), { HEAD: 'ref: refs/heads/main\n', 'refs/heads/.keep': '' })
        else writeFileSync(join(folder, name), name === '.git' ? 'gitdir: ../elsewhere\n' : '')
      }
      const ran = await plain(cwd, ...BASE)
      expect(ran, left.join(' ')).toEqual(empty)
      expect(existsSync(join(folder, 'site', '.well-known', 'orivon.json'))).toBe(true)
      for (const name of left) expect(existsSync(join(folder, name.replace(/\/$/, '')))).toBe(true)
    }
  })

  it('still refuses a folder that holds anything else beside them, as one that holds anything else alone', async () => {
    for (const other of ['README.md', '.gitignore', '.env', 'site']) {
      const cwd = temporary()
      writeFiles(join(cwd, 'my-names', '.git'), { HEAD: 'x' })
      writeFiles(join(cwd, 'my-names'), { [other]: 'mine\n' })
      expect(await plain(cwd, ...BASE), other).toEqual({ code: 1, out: [`problem my-names: ${words.initDirNotEmpty}`], err: [] })
      expect(existsSync(join(cwd, 'my-names', 'orivon.json')), other).toBe(false)
    }
    expect(words.initDirNotEmpty).toBe('is not an empty folder: init writes into a folder that does not exist yet or holds nothing but .git, .gitattributes, .gitkeep, .keep')
  })

  it('takes a second --template as a wrong command line, writing nothing', async () => {
    const cwd = temporary()
    expect(await plain(cwd, 'init', 'x', '--template', 'name-resolution', '--template', 'tunnel')).toEqual({ code: 2, out: [], err: [words.usageError(words.optionRepeated('--template'))] })
    expect(await plain(cwd, 'init', 'x', '--template=tunnel', '--template=tunnel')).toMatchObject({ code: 2 })
    expect(existsSync(join(cwd, 'x'))).toBe(false)
  })
})

describe('init with flags', () => {
  it('takes each answer from its flag', async () => {
    const cwd = temporary()
    const ran = await plain(cwd, ...BASE, '--package', 'com.example.words', '--name', 'Word Shop', '--namespace', '.shop', '--codes', 'NAMES_0_2')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    const root = join(cwd, 'my-names')
    expect(manifestOf(root)).toMatchObject({ id: 'com.example.words', name: 'Word Shop', integrations: [{ namespaces: ['.shop'], codes: ['NAMES_0_2'] }] })
    expect(readFileSync(join(root, 'site', 'resolver.js'), 'utf8')).toContain('NAMES_0_2: {')
    expect((await plain(root, 'check')).code).toBe(0)
  })

  it('refuses an answer that is wrong, naming the flag and what it must be, and writes nothing', async () => {
    const cwd = temporary()
    const ran = await plain(cwd, ...BASE, '--namespace', 'shop')
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([`problem --namespace: ${words.initAnswer('namespace', 'shop', 'a dot and a lower-case label such as .acme')}`])
    expect(existsSync(join(cwd, 'my-names'))).toBe(false)
  })

  it('takes a label with two hyphens in it, which the install plan routes, and writes a project check takes', async () => {
    const cwd = temporary()
    const ran = await plain(cwd, ...BASE, '--namespace', '.a--b')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(manifestOf(join(cwd, 'my-names'))).toMatchObject({ integrations: [{ namespaces: ['.a--b'] }] })
  })

  it('refuses a package name the Store would refuse, a namespace the browser keeps and a name with a quote in it', async () => {
    const cwd = temporary()
    expect((await plain(cwd, ...BASE, '--package', 'orivon.names')).out).toEqual([`problem --package: ${words.initPackageRefused('orivon.names')}`])
    expect((await plain(cwd, ...BASE, '--package', 'names')).out).toEqual([`problem --package: ${words.initPackageRefused('names')}`])
    expect((await plain(cwd, ...BASE, '--namespace', '.test')).out).toEqual([`problem --namespace: ${words.initNamespaceReserved('.test')}`])
    expect((await plain(cwd, ...BASE, '--namespace', '.example')).code).toBe(1)
    expect((await plain(cwd, ...BASE, '--namespace', '.uk')).out).toEqual([`problem --namespace: ${words.initNamespaceCountry('.uk')}`])
    for (const namespace of ['.-bad', '.bad-', '.1a', '.123']) expect((await plain(cwd, ...BASE, '--namespace', namespace)).out, namespace).toEqual([`problem --namespace: ${words.initNamespaceUnroutable(namespace)}`])
    expect((await plain(cwd, ...BASE, '--name', 'Say "hi"')).code).toBe(1)
    expect((await plain(cwd, ...BASE, '--codes', 'names_0_3')).code).toBe(1)
    expect(existsSync(join(cwd, 'my-names'))).toBe(false)
  })
})

describe('init names the package after the folder', () => {
  const idOf = async (cwd: string, folder: string, ...flags: string[]): Promise<unknown> => {
    const ran = await plain(cwd, 'init', folder, '--template', 'name-resolution', '--yes', ...flags)
    expect(ran.code, `${folder}: ${ran.out.join('\n')}`).toBe(0)
    return manifestOf(join(cwd, folder))['id']
  }

  it('takes the template\'s prefix and the folder\'s name, so two projects of one template never share a package name', async () => {
    const cwd = temporary()
    expect(await idOf(cwd, 'first')).toBe('com.acme.first')
    expect(await idOf(cwd, 'second')).toBe('com.acme.second')
    expect(await idOf(cwd, 'names')).toBe('com.acme.names')
    expect(await idOf(cwd, 'a/b/shop-names')).toBe('com.acme.shop-names')
    expect(await idOf(cwd, 'orivon-thing')).toBe('com.acme.orivon-thing')
    expect(await idOf(cwd, '9')).toBe('com.acme.9')
  })

  it('keeps the template\'s default for a folder name that is no label of a package name', async () => {
    const cwd = temporary()
    for (const folder of ['My_Names', 'Shop', 'my names', 'v1.2', '-names', 'names-', 'a'.repeat(121)]) expect(await idOf(cwd, folder), folder).toBe('com.acme.names')
  })

  it('names the folder the command runs in for a dot, and lets a flag or an answer win', async () => {
    const cwd = temporary()
    mkdirSync(join(cwd, 'in-here'))
    const ran = await plain(join(cwd, 'in-here'), 'init', '.', '--template', 'name-resolution', '--yes')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(manifestOf(join(cwd, 'in-here'))['id']).toBe('com.acme.in-here')
    expect(await idOf(cwd, 'flagged', '--package', 'com.example.words')).toBe('com.example.words')
    const { ran: asked, questions } = await asking(cwd, ['init', 'asked-names', '--template', 'name-resolution'], ['', '', '', ''])
    expect(asked.code, asked.out.join('\n')).toBe(0)
    expect(questions[0]).toBe(words.initPrompt('Package name', 'com.acme.asked-names'))
    expect(manifestOf(join(cwd, 'asked-names'))['id']).toBe('com.acme.asked-names')
    const given = await asking(cwd, ['init', 'given-names', '--template', 'name-resolution'], ['com.example.given', '', '', ''])
    expect(manifestOf(join(cwd, 'given-names'))['id']).toBe('com.example.given')
    expect(given.questions[0]).toBe(words.initPrompt('Package name', 'com.acme.given-names'))
  })

  it('does the same for every integration template, in the first label of its own default\'s prefix, and leaves a site template its own id', async () => {
    for (const name of listTemplates()) {
      const read = readTemplate(name)
      if ('reason' in read) throw new Error(read.reason)
      // A desktop app, and a plugin's project, has no manifest until `build` writes one.
      if (read.template.kind === 'desktop' || read.template.kind === 'plugin' || read.template.kind === 'linux') continue
      const cwd = temporary()
      const ran = await plain(cwd, 'init', 'my-project', '--template', name, '--yes')
      expect(ran.code, `${name}: ${ran.out.join('\n')}`).toBe(0)
      const named = read.template.prompts.find((prompt) => prompt.key === 'package')?.default.replace(/[^.]*$/, 'my-project')
      expect(manifestOf(join(cwd, 'my-project'))['id'], name).toBe(read.template.kind === 'site' ? 'my-site' : named)
    }
  })
})

describe('init with a flag for every question of a template', () => {
  const PROTOCOL = ['init', 'my-pages', '--template', 'protocol']
  const flagged = (template: string, ...flags: string[]): string[] => ['init', 'proj', '--template', template, ...flags]

  it('takes --scheme from its flag and every other answer from its default, asking nothing with --yes', async () => {
    const cwd = temporary()
    const { ran, questions } = await asking(cwd, [...PROTOCOL, '--scheme', 'demo', '--yes'], [])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(questions).toEqual([])
    expect(manifestOf(join(cwd, 'my-pages'))).toMatchObject({ id: 'com.acme.my-pages', name: 'Acme pages', integrations: [{ schemes: ['demo'] }] })
    const other = await plain(temporary(), ...PROTOCOL, '--scheme=pages', '--yes')
    expect(other.code, other.out.join('\n')).toBe(0)
  })

  it('writes the scheme a flag gives into the manifest', async () => {
    const cwd = temporary()
    expect((await plain(cwd, ...PROTOCOL, '--scheme', 'pages', '--yes')).code).toBe(0)
    expect(manifestOf(join(cwd, 'my-pages'))).toMatchObject({ integrations: [{ schemes: ['pages'], loadingScreen: { title: 'Opening pages://' } }] })
  })

  it('takes the address of a score provider and both addresses of a search engine, equals sign or not', async () => {
    const score = temporary()
    expect((await plain(score, ...flagged('web3-score', '--address', 'scores.acme.eth', '--yes'))).code).toBe(0)
    expect(manifestOf(join(score, 'proj'))).toMatchObject({ integrations: [{ address: 'scores.acme.eth' }] })
    const search = temporary()
    const ran = await plain(search, ...flagged('search', '--url=https://find.example.org/s?q=%s', '--suggest', 'https://find.example.org/hint?q=%s', '--yes'))
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(manifestOf(join(search, 'proj'))).toMatchObject({ integrations: [{ url: 'https://find.example.org/s?q=%s', suggest: 'https://find.example.org/hint?q=%s' }] })
  })

  it('says which address an init with --yes left at a placeholder, once for each, and says nothing when every address was given', async () => {
    const said = (key: string, value: string): string => `warning .well-known/orivon.json: ${words.placeholderAddress(`integrations[0].${key}`, value, words.PLACEHOLDER_USE[key] as string)}`
    const url = 'https://find.acme.org/s?q=%s'
    const suggest = 'https://find.acme.org/hint?q=%s'
    const lines = (ran: Ran): string[] => ran.out.filter((line) => line.startsWith('warning '))
    const mine = await plain(temporary(), ...flagged('search', '--url', url, '--yes'))
    expect(mine.code, mine.out.join('\n')).toBe(0)
    expect(lines(mine)).toEqual([said('suggest', 'https://example.com/suggest?q=%s')])
    const defaults = await plain(temporary(), ...flagged('search', '--yes'))
    expect(lines(defaults)).toEqual([said('url', 'https://example.com/search?q=%s'), said('suggest', 'https://example.com/suggest?q=%s')])
    expect(lines(await plain(temporary(), ...flagged('search', '--url', url, '--suggest', suggest, '--yes')))).toEqual([])
    expect(lines(await plain(temporary(), ...flagged('web3-score', '--yes')))).toEqual([said('address', 'https://example.com/score')])
    expect(lines(await plain(temporary(), ...flagged('web3-score', '--address', 'scores.acme.eth', '--yes')))).toEqual([])
    expect(lines(await plain(temporary(), ...flagged('web3-score', '--address', 'https://example.net/score', '--yes')))).toEqual([said('address', 'https://example.net/score')])
  })

  it('asks no more than --yes allows and still asks the questions a flag does not answer without it', async () => {
    const yes = await asking(temporary(), [...BASE, '--yes'], [])
    expect(yes.ran.code, yes.ran.out.join('\n')).toBe(0)
    expect(yes.questions).toEqual([])
    const some = await asking(temporary(), [...PROTOCOL, '--scheme', 'pages'], ['', ''])
    expect(some.ran.code, some.ran.out.join('\n')).toBe(0)
    expect(some.questions).toEqual([words.initPrompt('Package name', 'com.acme.my-pages'), words.initPrompt('Display name', 'Acme pages')])
  })

  it('holds a flag to the pattern and the rules of its question, with --yes too', async () => {
    const cwd = temporary()
    const scheme = await plain(cwd, ...PROTOCOL, '--scheme', 'Not A Scheme', '--yes')
    expect(scheme.code).toBe(1)
    expect(scheme.out).toEqual([`problem --scheme: ${words.initAnswer('scheme', 'Not A Scheme', 'a lower-case letter, then lower-case letters and digits, at most 31 characters in all, such as demo')}`])
    expect((await plain(cwd, ...flagged('search', '--url', 'https://%s.example.org/', '--yes'))).code).toBe(1)
    expect((await plain(cwd, ...flagged('web3-score', '--address', 'http://scores.example.org', '--yes'))).code).toBe(1)
    expect((await plain(cwd, ...PROTOCOL, '--package', 'orivon.pages', '--yes')).out).toEqual([`problem --package: ${words.initPackageRefused('orivon.pages')}`])
    expect(existsSync(join(cwd, 'my-pages'))).toBe(false)
    expect(existsSync(join(cwd, 'proj'))).toBe(false)
  })

  it('names the questions of the template when a flag is none of them, and writes nothing', async () => {
    const cwd = temporary()
    expect(await plain(cwd, ...PROTOCOL, '--bogus', 'x', '--yes')).toEqual({ code: 2, out: [], err: [words.usageError(words.initFlagUnknown('bogus', 'protocol', ['package', 'name', 'scheme']))] })
    expect(words.initFlagUnknown('bogus', 'protocol', ['package', 'name', 'scheme'])).toBe('--bogus answers no question of the protocol template, which asks --package, --name, --scheme')
    expect((await plain(cwd, ...PROTOCOL, '--namespace', '.acme')).code).toBe(2)
    expect((await plain(cwd, ...PROTOCOL, '--yes=1')).code).toBe(2)
    expect((await plain(cwd, ...PROTOCOL, '--scheme')).err).toEqual([words.usageError(words.optionNeedsValue('--scheme'))])
    expect((await plain(cwd, ...PROTOCOL, '--__proto__', 'x')).err).toEqual([words.usageError(words.initFlagUnknown('__proto__', 'protocol', ['package', 'name', 'scheme']))])
    expect(existsSync(join(cwd, 'my-pages'))).toBe(false)
  })

  it('takes every question of every template as a flag, giving the project that its defaults give', async () => {
    for (const name of listTemplates()) {
      const read = readTemplate(name)
      if ('reason' in read) throw new Error(read.reason)
      // A Linux template installs what it names, which `linux-init.test.ts` covers with a stand-in.
      if (read.template.kind === 'linux') continue
      const cwd = temporary()
      // The package default ends with the folder's name, which `flagged` makes `proj`.
      const flags = read.template.prompts.flatMap((prompt) => [`--${prompt.key}`, prompt.key === 'package' ? prompt.default.replace(/[^.]*$/, 'proj') : prompt.default])
      const ran = await plain(cwd, ...flagged(name, ...flags, '--yes'))
      expect(ran.code, `${name}: ${ran.out.join('\n')}`).toBe(0)
      const defaults = await plain(temporary(), ...flagged(name))
      expect(ran.out, name).toEqual(defaults.out)
    }
  })
})

describe('init refuses', () => {
  it('a folder that is not empty, and a path that is a file, leaving what is there as it was', async () => {
    const cwd = temporary()
    writeFiles(join(cwd, 'full'), { 'mine.txt': 'mine\n' })
    expect(await plain(cwd, 'init', 'full', '--template', 'name-resolution')).toEqual({ code: 1, out: [`problem full: ${words.initDirNotEmpty}`], err: [] })
    expect(readFileSync(join(cwd, 'full', 'mine.txt'), 'utf8')).toBe('mine\n')
    expect(existsSync(join(cwd, 'full', 'site'))).toBe(false)
    writeFileSync(join(cwd, 'afile'), 'x')
    expect((await plain(cwd, 'init', 'afile', '--template', 'name-resolution')).out).toEqual([`problem afile: ${words.initDirNotEmpty}`])
  })

  it('an unknown template or none, and a missing folder, as a wrong command line', async () => {
    const cwd = temporary()
    expect(await plain(cwd, 'init', 'x', '--template', 'nope')).toEqual({ code: 2, out: [], err: [words.usageError(words.initUnknownTemplate('nope', listTemplates()))] })
    expect(await plain(cwd, 'init', 'x')).toEqual({ code: 2, out: [], err: [words.usageError(words.initNeedsTemplate(listTemplates()))] })
    expect(await plain(cwd, 'init', '--template', 'name-resolution')).toEqual({ code: 2, out: [], err: [words.usageError(words.missingArgument('init', 'dir'))] })
    expect(await plain(cwd, 'init', 'a', 'b', '--template', 'name-resolution')).toMatchObject({ code: 2 })
    expect(await plain(cwd, 'init', 'x', '--template', 'name-resolution', '--scheme', 'abc')).toEqual({ code: 2, out: [], err: [words.usageError(words.initFlagUnknown('scheme', 'name-resolution', ['package', 'name', 'namespace', 'codes']))] })
    expect(existsSync(join(cwd, 'x'))).toBe(false)
  })
})

describe('init with a person at the keyboard', () => {
  it('asks each question with its default, takes an empty answer as the default, and writes what was answered', async () => {
    const cwd = temporary()
    const { ran, questions } = await asking(cwd, BASE, ['com.example.words', '', '.shop', ''])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(questions).toEqual([
      words.initPrompt('Package name', 'com.acme.my-names'),
      words.initPrompt('Display name', 'Acme names'),
      words.initPrompt('Top-level domain to resolve', '.acme'),
      words.initPrompt('Code to provide', 'NAMES_0_3')
    ])
    expect(manifestOf(join(cwd, 'my-names'))).toMatchObject({ id: 'com.example.words', name: 'Acme names', integrations: [{ namespaces: ['.shop'], codes: ['NAMES_0_3'] }] })
  })

  it('does not ask what a flag answers', async () => {
    const cwd = temporary()
    const { ran, questions } = await asking(cwd, [...BASE, '--package', 'com.example.words', '--codes', 'NAMES_0_3'], ['Shop names', '.shop'])
    expect(ran.code).toBe(0)
    expect(questions).toEqual([words.initPrompt('Display name', 'Acme names'), words.initPrompt('Top-level domain to resolve', '.acme')])
  })

  it('says what is wrong with an answer and asks again, up to three times', async () => {
    const cwd = temporary()
    const { ran, questions } = await asking(cwd, BASE, ['', '', 'shop', '.test', '.shop', ''])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out.slice(0, 2)).toEqual([
      `problem namespace: ${words.initAnswer('namespace', 'shop', 'a dot and a lower-case label such as .acme')}`,
      `problem namespace: ${words.initNamespaceReserved('.test')}`
    ])
    expect(questions.filter((question) => question.startsWith('Top-level'))).toHaveLength(3)
    const giveUp = await asking(temporary(), BASE, ['', '', 'a', 'b', 'c'])
    expect(giveUp.ran.code).toBe(1)
    expect(giveUp.ran.out.filter((line) => line.startsWith('problem namespace'))).toHaveLength(3)
  })

  it('stops, naming the question, when the input ends', async () => {
    const cwd = temporary()
    const { ran } = await asking(cwd, BASE, ['com.example.words'])
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([`problem name: ${words.initNoAnswer('name')}`])
    expect(existsSync(join(cwd, 'my-names'))).toBe(false)
  })
})

describe('a template of another shape', () => {
  /** A template that asks only for a name and is told a flag for another question. */
  function root (): string {
    const dir = temporary()
    writeFiles(join(dir, 'tiny'), {
      'template.json': JSON.stringify({
        name: 'tiny', kind: 'integration', description: 'x', prompts: [{ key: 'name', label: 'Name', default: 'Tiny', pattern: '^[A-Za-z ]{1,20}$', hint: 'letters' }],
        placeholders: ['README.md'], vendor: []
      }),
      'README.md': '# {{name}}\n',
      'orivon.json': '{ "site": "site" }\n',
      'site/.well-known/orivon.json': '{ "orivonApiVersion": 0, "id": "com.example.tiny", "name": "T", "version": "1.0.0", "entry": "index.html", "capabilities": {} }\n',
      'site/index.html': '<title>t</title>\n'
    })
    return dir
  }

  const parse = (argv: string[]): Parameters<typeof initProject>[0] => {
    const result = parseArgs('init', argv, spec)
    if (!result.ok) throw new Error(result.message)
    return result.parsed
  }

  async function initOver (templates: string, cwd: string, argv: string[]): Promise<Ran> {
    const out: string[] = []
    const err: string[] = []
    const code = await initProject(parse(argv), { cwd, env: NO_ENV, out: (line) => out.push(line), err: (line) => err.push(line) }, templates)
    return { code, out, err }
  }

  it('writes it, with the one question answered by its default', async () => {
    const cwd = temporary()
    const ran = await initOver(root(), cwd, ['proj', '--template', 'tiny'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(readFileSync(join(cwd, 'proj', 'README.md'), 'utf8')).toBe('# Tiny\n')
  })

  it('refuses a flag for a question the template does not ask', async () => {
    const cwd = temporary()
    expect(await initOver(root(), cwd, ['proj', '--template', 'tiny', '--codes', 'NAMES_0_3'])).toEqual({ code: 2, out: [], err: [words.usageError(words.initFlagUnknown('codes', 'tiny', ['name']))] })
  })

  it('refuses a template whose own files are at fault, before it writes anything', async () => {
    const cwd = temporary()
    const templates = root()
    writeFileSync(join(templates, 'tiny', 'site', 'index.html'), '<title>{{who}}</title>\n')
    const ran = await initOver(templates, cwd, ['proj', '--template', 'tiny'])
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([`problem tiny: ${words.initTemplateBroken('tiny', [words.templateNotListed('site/index.html'), words.templateUnknownPlaceholder('site/index.html', 'who')].join('; '))}`])
    expect(existsSync(join(cwd, 'proj'))).toBe(false)
  })

  it('says a template.json it cannot use', async () => {
    const cwd = temporary()
    const templates = root()
    writeFileSync(join(templates, 'tiny', 'template.json'), '{ "name": "tiny" }')
    expect((await initOver(templates, cwd, ['proj', '--template', 'tiny'])).out).toEqual([`problem tiny: ${words.initTemplateBroken('tiny', words.templateShape)}`])
  })
})
