// `init` with no folder and no template, by the order it decides in: a project file already here, an Electron app, a framework it
// knows, a folder of pages, and otherwise a new project from the framework template, merged into the folder's package.json and
// installed. The install runs a stand-in package manager put first on the PATH, which says what it was asked and where.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, realpathSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import { TEMPLATES_ROOT } from '../src/scaffold.ts'
import { SDK_VERSION } from '../src/version.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { managerScript, pathWith, writeStandIn } from './stand-in.ts'
import { INVITE_FILES, INVITE_LINE, STATE_IGNORE, withoutInvite } from './init-invite-support.ts'

const TREES = fileURLToPath(new URL('./fixtures/frameworks/', import.meta.url))
const BIN = fileURLToPath(new URL('../bin/orivon-sdk.js', import.meta.url))
const REACT = join(TEMPLATES_ROOT, 'web3site-react')
const TEMPLATE_PACKAGE = JSON.parse(readFileSync(join(REACT, 'package.json'), 'utf8')) as { dependencies: Record<string, string>, devDependencies: Record<string, string>, scripts: Record<string, string> }
const TS_FILES = ['.gitignore', 'index.html', 'orivon.json', 'package.json', 'src/App.tsx', 'src/main.tsx', 'tsconfig.json', 'vite.config.ts']

interface Result {
  code: number
  out: string[]
  err: string[]
  questions: string[]
  /** Each install the stand-in package manager was asked for: `<manager> <arguments> in <folder>`. */
  installs: string[]
}

/** A folder with a stand-in for each package manager, which logs its call beside itself and ends with `FAKE_EXIT`. */
function managers (): string {
  const bin = temporary()
  for (const name of ['npm', 'pnpm', 'yarn', 'bun']) {
    writeStandIn(bin, name, managerScript(name, join(bin, 'log'), `${name}: added 0 packages`))
  }
  return bin
}

async function init (cwd: string, argv: string[] = [], options: { answers?: string[], scripted?: boolean, fail?: boolean } = {}): Promise<Result> {
  const out: string[] = []
  const err: string[] = []
  const questions: string[] = []
  const queue = [...(options.answers ?? [])]
  const bin = managers()
  const env = { PATH: pathWith(bin), ...(options.fail === true ? { FAKE_EXIT: '3' } : {}) }
  const io: Io = { cwd, env, out: (line) => out.push(line), err: (line) => err.push(line) }
  if (options.answers !== undefined) {
    io.ask = async (question) => { questions.push(question); return queue.shift() }
    if (options.scripted === true) io.scripted = true
  }
  const code = await main(['init', ...argv], io)
  const log = join(bin, 'log')
  return { code, out, err, questions, installs: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [] }
}

function snapshot (root: string, at = ''): Record<string, string> {
  const found: Record<string, string> = {}
  for (const entry of readdirSync(join(root, at))) {
    const path = at === '' ? entry : `${at}/${entry}`
    if (statSync(join(root, path)).isDirectory()) Object.assign(found, snapshot(root, path))
    else found[path] = readFileSync(join(root, path), 'utf8')
  }
  return found
}

function copyOf (name: string): string {
  const root = temporary()
  cpSync(join(TREES, name), root, { recursive: true })
  return root
}

/** A folder as `npm install orivon-sdk` leaves it: the package in `dependencies`, its lock file, and nothing else of a project. */
function withOrivonSdk (): string {
  const root = temporary()
  writeFileSync(join(root, 'package.json'), `${JSON.stringify({ dependencies: { 'orivon-sdk': '^0.0.0' } }, null, 2)}\n`)
  writeFileSync(join(root, 'package-lock.json'), '{}\n')
  return root
}

const json = (root: string, file: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, file), 'utf8')) as Record<string, unknown>

describe('init decides in order', () => {
  it('stops at an orivon.json that is there, before it reads or asks anything, and writes nothing', async () => {
    const root = withOrivonSdk()
    writeFileSync(join(root, 'orivon.json'), '{}\n')
    writeFileSync(join(root, 'package.json'), '{ "broken": ')
    const before = snapshot(root)
    const ran = await init(root, [], { answers: [] })
    expect(ran).toMatchObject({ code: 1, out: [words.findingLine({ level: 'problem', file: 'orivon.json', what: words.initFileExists })], questions: [], installs: [] })
    expect(snapshot(root)).toEqual(before)
  })

  it('takes an Electron app for one before the framework it is built with: the electron block, and no framework', async () => {
    const root = copyOf('vite')
    const pkg = json(root, 'package.json')
    writeFileSync(join(root, 'package.json'), JSON.stringify({ ...pkg, main: 'main.js', devDependencies: { ...(pkg['devDependencies'] as object), electron: '^39.0.0' } }))
    writeFileSync(join(root, 'main.js'), "require('electron')\n")
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out[0]).toBe(words.ELECTRON_FOUND)
    expect(withoutInvite(json(root, 'orivon.json'))).toEqual({ electron: { main: 'main.js', page: 'dist/index.html', build: 'vite build', start: 'vite' } })
  })

  it('writes the framework of a project it knows, React for Vite with react, and the advice it gave before, and scaffolds nothing', async () => {
    const root = copyOf('vite')
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(json(root, 'orivon.json')['framework']).toBe('react')
    expect(ran.out[0]).toBe(words.initDetected('Vite', words.initByDependency('vite')))
    expect(ran.out.some((line) => line.startsWith('Routing: '))).toBe(true)
    expect(existsSync(join(root, 'src', 'App.tsx'))).toBe(false)
    expect(ran.installs).toEqual([])
  })

  it('names Vue and Svelte on Vite by their dependency, and a Vite project with neither as vite', async () => {
    for (const [dependency, framework] of [['vue', 'vue'], ['svelte', 'svelte'], [undefined, 'vite']] as const) {
      const root = temporary()
      writeFileSync(join(root, 'package.json'), JSON.stringify({ devDependencies: { vite: '^8.0.0', ...(dependency === undefined ? {} : { [dependency]: '^5.0.0' }) } }))
      expect((await init(root)).code).toBe(0)
      expect(json(root, 'orivon.json')['framework'], framework).toBe(framework)
    }
  })

  it('takes a folder of pages at its root as it is: orivon.json says html, and nothing else changes but the visitor page\'s pictures', async () => {
    const root = copyOf('plain-at-root')
    writeFileSync(join(root, '.gitignore'), 'node_modules\n')
    const before = snapshot(root)
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    const text = readFileSync(join(root, 'orivon.json'), 'utf8')
    expect(`${JSON.stringify(withoutInvite(JSON.parse(text) as Record<string, unknown>), null, 2)}\n`).toBe(`${JSON.stringify({ framework: 'html' }, null, 2)}\n`)
    const after = snapshot(root)
    expect(Object.keys(after).sort()).toEqual([...Object.keys(before), 'orivon.json', ...INVITE_FILES].sort())
    for (const path of Object.keys(before)) expect(after[path], path).toBe(before[path])
    expect(ran.out.slice(0, 2)).toEqual([words.initDetected('plain HTML', words.initByFile('index.html')), words.initWroteSite(['orivon.json'])])
    expect(ran.installs).toEqual([])
  })

  it('takes a folder of pages with no package.json the same way', async () => {
    const root = temporary()
    writeFileSync(join(root, 'index.html'), '<!doctype html>\n<title>Pages</title>\n')
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(Object.keys(snapshot(root)).sort()).toEqual(['index.html', 'orivon.json', ...INVITE_FILES].sort())
    expect(withoutInvite(json(root, 'orivon.json'))).toEqual({ framework: 'html' })
  })

  it('asks for the build of a project with a build script it does not know, and never writes a new project into it', async () => {
    // A package.json build script says the folder holds a project already, built some way the table does not know.
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'made', scripts: { build: 'make site' } }))
    const ran = await init(root)
    expect(ran.code).toBe(2)
    expect(ran.err).toEqual([words.usageError(words.initNeedsAnswers(['--output']))])
    expect(Object.keys(snapshot(root))).toEqual(['package.json'])
  })

  it('writes a new project in a folder that holds nothing else, React and TypeScript with --yes, and installs it', async () => {
    const root = temporary()
    const ran = await init(root, ['--yes'])
    expect(ran.err).toEqual([])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(Object.keys(snapshot(root)).sort()).toEqual([...TS_FILES, ...INVITE_FILES].sort())
    for (const file of TS_FILES.filter((one) => one !== 'package.json' && one !== 'orivon.json')) expect(readFileSync(join(root, file), 'utf8'), file).toBe(readFileSync(join(REACT, file), 'utf8'))
    const pkg = json(root, 'package.json')
    expect(pkg['dependencies']).toEqual(TEMPLATE_PACKAGE.dependencies)
    expect(pkg['devDependencies']).toEqual({ ...TEMPLATE_PACKAGE.devDependencies, 'orivon-sdk': SDK_VERSION })
    expect(withoutInvite(json(root, 'orivon.json'))).toEqual({ framework: 'react' })
    expect(ran.installs).toEqual([`npm install in ${realpathSync(root)}`])
    expect(pkg['name']).toBe(basename(root).toLowerCase())
    expect(ran.out).toEqual([
      words.initScaffolding('React', 'TypeScript'),
      words.initWroteProject(TS_FILES),
      words.initNamed(basename(root).toLowerCase(), true, false),
      INVITE_LINE,
      words.initInstalling('npm install'),
      'npm: added 0 packages',
      ...words.initNextNew('src/App.tsx', 'npx')
    ])
  })
})

describe('init merges a new project into the folder\'s package.json', () => {
  it('adds what `npm install orivon-sdk` left out, keeps orivon-sdk where it is, and says what it added', async () => {
    const root = withOrivonSdk()
    const ran = await init(root, ['--yes'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    const pkg = json(root, 'package.json')
    expect(pkg['dependencies']).toEqual({ ...TEMPLATE_PACKAGE.dependencies, 'orivon-sdk': '^0.0.0' })
    expect(pkg['devDependencies']).toEqual(TEMPLATE_PACKAGE.devDependencies)
    expect(Object.keys(pkg)).toEqual(['dependencies', 'name', 'private', 'version', 'type', 'scripts', 'devDependencies'])
    const added = ['name', 'private', 'version', 'type', 'scripts.start', 'scripts.build', ...Object.keys(TEMPLATE_PACKAGE.dependencies).map((name) => `dependencies.${name}`), ...Object.keys(TEMPLATE_PACKAGE.devDependencies).map((name) => `devDependencies.${name}`)]
    expect(ran.out).toContain(words.initPackageAdded(added))
    expect(ran.out).toContain(words.initWroteProject(TS_FILES.filter((file) => file !== 'package.json')))
    expect(ran.installs).toEqual([`npm install in ${realpathSync(root)}`])
  })

  it('never changes a key the developer set, names each it kept that the template would have set otherwise, and keeps their indentation', async () => {
    const root = temporary()
    const own = { name: 'mine', type: 'commonjs', scripts: { start: 'node server.js', test: 'vitest' }, dependencies: { react: '^18.3.0' }, devDependencies: { 'orivon-sdk': '1.0.0' } }
    writeFileSync(join(root, 'package.json'), `${JSON.stringify(own, null, 4)}\n`)
    const ran = await init(root, ['--yes'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    const text = readFileSync(join(root, 'package.json'), 'utf8')
    expect(text.split('\n')[1]).toBe('    "name": "mine",')
    const pkg = JSON.parse(text) as typeof own & Record<string, unknown>
    expect(pkg).toMatchObject({ name: 'mine', type: 'commonjs', scripts: { start: 'node server.js', test: 'vitest', build: 'orivon-sdk build' } })
    expect(pkg.dependencies.react).toBe('^18.3.0')
    expect(pkg.devDependencies['orivon-sdk']).toBe('1.0.0')
    expect(ran.out).toContain(words.initPackageKept(['type', 'scripts.start', 'dependencies.react']))
  })

  it('adds the lines of its .gitignore to the folder\'s own, each once', async () => {
    const root = temporary()
    writeFileSync(join(root, '.gitignore'), 'node_modules\n.env\n')
    const ran = await init(root, ['--yes'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(readFileSync(join(root, '.gitignore'), 'utf8')).toBe(`node_modules\n.env\ndist/\n${STATE_IGNORE}`)
    expect(ran.out).toContain(words.initIgnored(['dist/', '.orivon/*', '!.orivon/visitor-page/']))
  })
})

describe('init writes no new project over a file that is there', () => {
  it('names each file it would have written, writes nothing at all, and installs nothing', async () => {
    const root = withOrivonSdk()
    mkdirSync(join(root, 'src'))
    writeFileSync(join(root, 'src', 'App.tsx'), 'export default function App () { return null }\n')
    writeFileSync(join(root, 'tsconfig.json'), '{}\n')
    const before = snapshot(root)
    const ran = await init(root, ['--yes', '--framework', 'react', '--lang', 'ts'])
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([
      words.findingLine({ level: 'problem', file: 'src/App.tsx', what: words.initScaffoldClash }),
      words.findingLine({ level: 'problem', file: 'tsconfig.json', what: words.initScaffoldClash })
    ])
    expect(snapshot(root)).toEqual(before)
    expect(ran.installs).toEqual([])
  })

  it('takes a file where a folder of the project goes for a clash too', async () => {
    const root = withOrivonSdk()
    writeFileSync(join(root, 'src'), 'a file\n')
    const before = snapshot(root)
    const ran = await init(root, ['--yes'])
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([words.findingLine({ level: 'problem', file: 'src', what: words.initScaffoldClash })])
    expect(snapshot(root)).toEqual(before)
  })
})

describe('init chooses the template of a new project', () => {
  it('writes the JavaScript twin for --lang js: the same project with .jsx files, no tsconfig.json and no type packages', async () => {
    const root = temporary()
    const ran = await init(root, ['--framework', 'react', '--lang', 'js'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(Object.keys(snapshot(root)).sort()).toEqual(['.gitignore', 'index.html', 'orivon.json', 'package.json', 'src/App.jsx', 'src/main.jsx', 'vite.config.js', ...INVITE_FILES].sort())
    expect(Object.keys(json(root, 'package.json')['devDependencies'] as object).sort()).toEqual(['@vitejs/plugin-react', 'orivon-sdk', 'vite'])
    expect(ran.out[0]).toBe(words.initScaffolding('React', 'JavaScript'))
    expect(ran.out.at(-2)).toBe('  put your page in src/App.jsx')
  })

  it('writes Vue and Svelte on Vite, in TypeScript and in JavaScript, each from its template with the framework in orivon.json', async () => {
    const FILES: Readonly<Record<string, readonly string[]>> = {
      'vue/ts': ['.gitignore', 'index.html', 'orivon.json', 'package.json', 'src/App.vue', 'src/main.ts', 'src/router.ts', 'tsconfig.json', 'vite.config.ts'],
      'vue/js': ['.gitignore', 'index.html', 'orivon.json', 'package.json', 'src/App.vue', 'src/main.js', 'src/router.js', 'vite.config.js'],
      'svelte/ts': ['.gitignore', 'index.html', 'orivon.json', 'package.json', 'src/App.svelte', 'src/main.ts', 'tsconfig.json', 'vite.config.ts'],
      'svelte/js': ['.gitignore', 'index.html', 'orivon.json', 'package.json', 'src/App.svelte', 'src/main.js', 'vite.config.js']
    }
    for (const [choice, files] of Object.entries(FILES)) {
      const [framework = '', lang = ''] = choice.split('/')
      const root = temporary()
      const ran = await init(root, ['--framework', framework, '--lang', lang])
      expect(ran.code, ran.out.join('\n')).toBe(0)
      expect(Object.keys(snapshot(root)).sort(), choice).toEqual([...files, ...INVITE_FILES].sort())
      expect(withoutInvite(json(root, 'orivon.json')), choice).toEqual({ framework })
      expect(ran.out[0]).toBe(words.initScaffolding(framework === 'vue' ? 'Vue' : 'Svelte', lang === 'ts' ? 'TypeScript' : 'JavaScript'))
      expect(ran.installs).toEqual([`npm install in ${realpathSync(root)}`])
    }
  })

  it('writes the Next.js project for --framework next, in TypeScript and in JavaScript, with the configuration that calls withOrivon', async () => {
    const root = temporary()
    const ran = await init(root, ['--framework', 'next', '--yes'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(Object.keys(snapshot(root)).sort()).toEqual(['.gitignore', 'app/layout.tsx', 'app/page.tsx', 'next.config.ts', 'orivon-env.d.ts', 'orivon.json', 'package.json', 'tsconfig.json', ...INVITE_FILES].sort())
    expect(withoutInvite(json(root, 'orivon.json'))).toEqual({ framework: 'next' })
    expect(snapshot(root)['next.config.ts']).toContain('export default withOrivon(nextConfig)')
    expect(json(root, 'package.json')).toMatchObject({ type: 'module', scripts: { start: 'orivon-sdk start', build: 'orivon-sdk build' }, dependencies: { next: '16.5.1' }, devDependencies: { 'orivon-sdk': SDK_VERSION } })
    expect(ran.out[0]).toBe(words.initScaffolding('Next.js', 'TypeScript'))
    expect(ran.out.at(-2)).toBe('  put your page in app/page.tsx')

    const twin = temporary()
    const inJs = await init(twin, ['--framework', 'next', '--lang', 'js'])
    expect(inJs.code, inJs.out.join('\n')).toBe(0)
    expect(Object.keys(snapshot(twin)).sort()).toEqual(['.gitignore', 'app/layout.jsx', 'app/page.jsx', 'next.config.js', 'orivon-env.d.ts', 'orivon.json', 'package.json', ...INVITE_FILES].sort())
    expect(Object.keys(json(twin, 'package.json')['devDependencies'] as object)).toEqual(['orivon-sdk'])
  })

  it('names orivon-sdk\'s types in each project in TypeScript, where its framework reads the types no file imports, so the global orivon and the electron module are typed', async () => {
    for (const framework of ['react', 'vue', 'svelte']) {
      const root = temporary()
      expect((await init(root, ['--framework', framework, '--lang', 'ts'])).code).toBe(0)
      const options = (json(root, 'tsconfig.json') as { compilerOptions: { types: string[] } }).compilerOptions
      expect(options.types, framework).toContain('orivon-sdk/globals')
      expect(options.types, framework).toContain('orivon-sdk/types/electron')
      expect(options.types, framework).toContain('vite/client')
    }
    // Next.js writes next-env.d.ts again on each run and its tsconfig.json limits no types: a file of its own, which the tsconfig includes.
    const next = temporary()
    expect((await init(next, ['--framework', 'next', '--yes'])).code).toBe(0)
    expect(readFileSync(join(next, 'orivon-env.d.ts'), 'utf8')).toMatch(/^\/\/\/ <reference types="orivon-sdk\/globals" \/>\n\/\/\/ <reference types="orivon-sdk\/types\/electron" \/>\n/)
    const tsconfig = json(next, 'tsconfig.json') as { include: string[], compilerOptions: Record<string, unknown> }
    expect(tsconfig.include).toContain('**/*.ts')
    expect(tsconfig.compilerOptions['types']).toBeUndefined()
  })

  it('refuses a framework or a language it does not know, naming the ones it takes', async () => {
    expect((await init(temporary(), ['--framework', 'angular', '--yes'])).err).toEqual([words.usageError(words.initChoiceUnknown('framework', 'angular', words.INIT_FRAMEWORKS))])
    expect((await init(temporary(), ['--lang', 'coffee', '--yes'])).err).toEqual([words.usageError(words.initChoiceUnknown('lang', 'coffee', words.INIT_LANGS))])
  })

  it('stops and names the flags when nobody is at a terminal and --yes is not given, and goes on when both choices are flags', async () => {
    const root = temporary()
    for (const options of [{}, { answers: ['react', 'ts'], scripted: true }]) {
      const ran = await init(root, [], options)
      expect(ran).toMatchObject({ code: 2, out: [], err: [words.usageError(words.initScaffoldNeedsChoice)], questions: [] })
      expect(readdirSync(root)).toEqual([])
    }
    expect((await init(root, ['--framework', 'react'])).err).toEqual([words.usageError(words.initScaffoldNeedsChoice)])
    expect((await init(root, ['--framework', 'react', '--lang', 'ts'])).code).toBe(0)
  })

  it('asks at a terminal, React and TypeScript when the answer is empty, and asks again after an answer it cannot take', async () => {
    const root = temporary()
    const ran = await init(root, [], { answers: ['angular', '', ''] })
    expect(ran.code, ran.out.join('\n')).toBe(0)
    const framework = words.initPrompt(words.initAskFramework, 'react')
    expect(ran.questions).toEqual([framework, framework, words.initPrompt(words.initAskLang, 'ts')])
    expect(ran.out[0]).toBe(words.findingLine({ level: 'problem', file: 'framework', what: words.initChoiceUnknown('framework', 'angular', words.INIT_FRAMEWORKS) }))
    expect(existsSync(join(root, 'src', 'App.tsx'))).toBe(true)
  })

  it('asks only what no flag answers', async () => {
    const ran = await init(temporary(), ['--lang', 'js'], { answers: [''] })
    expect(ran.questions).toEqual([words.initPrompt(words.initAskFramework, 'react')])
    expect(ran.out).toContain(words.initScaffolding('React', 'JavaScript'))
  })

  it('refuses --framework and --lang in a folder that already holds a project, since they choose a new one', async () => {
    const root = copyOf('vite')
    const before = snapshot(root)
    expect((await init(root, ['--framework', 'react'])).err).toEqual([words.usageError(words.initChoiceNotNew('framework', 'Vite'))])
    expect((await init(copyOf('plain-at-root'), ['--lang', 'ts'])).err).toEqual([words.usageError(words.initChoiceNotNew('lang', 'plain HTML'))])
    expect(snapshot(root)).toEqual(before)
  })
})

describe('init installs a new project', () => {
  it('with the package manager the folder already uses', async () => {
    const root = withOrivonSdk()
    writeFileSync(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n')
    const ran = await init(root, ['--yes'])
    expect(ran.installs).toEqual([`pnpm install in ${realpathSync(root)}`])
    expect(ran.out).toContain(words.initInstalling('pnpm install'))
  })

  it('says to start with pnpm exec where pnpm installs: npx starts the Windows launcher pnpm writes from the current folder', async () => {
    const pnpm = (): string => {
      const root = withOrivonSdk()
      writeFileSync(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n')
      return root
    }
    expect((await init(pnpm(), ['--yes'])).out.at(-1)).toBe('  pnpm exec orivon-sdk start')
    expect((await init(pnpm(), ['--yes'], { fail: true })).out.at(-1)).toContain('run it yourself, then pnpm exec orivon-sdk start')
  })

  it('says how to finish when the install fails, leaving what it wrote, and ends with exit 1', async () => {
    const root = temporary()
    const ran = await init(root, ['--yes'], { fail: true })
    expect(ran.code).toBe(1)
    expect(ran.out.at(-1)).toBe(words.findingLine({ level: 'problem', file: 'package.json', what: words.initInstallFailed('npm install', 'exit 3', 'npx') }))
    expect(existsSync(join(root, 'src', 'App.tsx'))).toBe(true)
  })

  it('starts the package manager without a warning of Node, in a process of its own: Node warns once a process at most', () => {
    const root = temporary()
    const bin = managers()
    const ran = spawnSync(process.execPath, [BIN, 'init', '--yes'], { cwd: root, env: { ...process.env, PATH: pathWith(bin) }, encoding: 'utf8' })
    expect(ran.status, ran.stderr).toBe(0)
    expect(readFileSync(join(bin, 'log'), 'utf8')).toBe(`npm install in ${realpathSync(root)}\n`)
    expect(ran.stderr).not.toContain('Warning')
  })
})
