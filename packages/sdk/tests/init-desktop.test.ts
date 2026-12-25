// `init --desktop`: the desktop app beside the Web3site. In a folder with no project it writes the framework template and the
// desktop shell and installs once; in a Web3site it adds the shell and changes nothing the developer wrote; `--dry-run` names
// what it would do and writes nothing. The install runs a stand-in package manager put first on the PATH.
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { firstExampleFinds, firstExampleOf } from '../../../scripts/smoke-web3site.ts'
import { detect } from '../src/detect/index.ts'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import { loadProject, parseProjectText } from '../src/project.ts'
import { TEMPLATES_ROOT } from '../src/scaffold.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { managerScript, pathWith, writeStandIn } from './stand-in.ts'
import { INVITE_FILES, STATE_IGNORE, withoutInvite } from './init-invite-support.ts'

const TS_FILES = ['.gitignore', 'index.html', 'orivon.json', 'package.json', 'src/App.tsx', 'src/main.tsx', 'tsconfig.json', 'vite.config.ts']
const SHELL = ['main.cjs', 'vite.desktop.config.ts']
const BLOCK = { main: 'main.cjs', page: 'dist/index.html', build: 'npm run desktop:build', start: 'npm run desktop:dev' }
const ADDED = ['main', 'scripts.desktop', 'scripts.desktop:build', 'scripts.desktop:dev', 'dependencies.@electron/remote', 'devDependencies.electron']

interface Result {
  code: number
  out: string[]
  err: string[]
  /** Each install the stand-in package manager was asked for: `<manager> <arguments> in <folder>`. */
  installs: string[]
}

async function init (cwd: string, argv: string[] = []): Promise<Result> {
  const out: string[] = []
  const err: string[] = []
  const bin = temporary()
  for (const name of ['npm', 'pnpm', 'yarn', 'bun']) {
    writeStandIn(bin, name, managerScript(name, join(bin, 'log')))
  }
  const io: Io = { cwd, env: { PATH: pathWith(bin) }, out: (line) => out.push(line), err: (line) => err.push(line) }
  const code = await main(['init', ...argv], io)
  const log = join(bin, 'log')
  return { code, out, err, installs: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [] }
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

const json = (root: string, file: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, file), 'utf8')) as Record<string, unknown>
const template = (name: string, file: string): string => readFileSync(join(TEMPLATES_ROOT, name, file), 'utf8')
const fragment = (name: string): { main: string, scripts: Record<string, string>, dependencies: Record<string, string>, devDependencies: Record<string, string> } => JSON.parse(template(name, 'desktop/package.json')) as never

/** A Web3site as `init --yes` leaves it: the template in `framework` and `lang`, with no desktop app. */
async function web3site (framework = 'react', lang = 'ts'): Promise<string> {
  const root = temporary()
  const ran = await init(root, ['--yes', '--framework', framework, '--lang', lang])
  expect(ran.code, ran.out.join('\n')).toBe(0)
  return root
}

describe('init --desktop in a folder that holds no project', () => {
  it('writes the template and the desktop shell, and installs once', async () => {
    const root = temporary()
    const ran = await init(root, ['--desktop', '--yes'])
    expect(ran.err).toEqual([])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(Object.keys(snapshot(root)).sort()).toEqual([...TS_FILES, ...SHELL, ...INVITE_FILES].sort())
    expect(snapshot(root)['main.cjs']).toBe(template('web3site-react', 'desktop/main.cjs'))
    expect(snapshot(root)['vite.desktop.config.ts']).toBe(template('web3site-react', 'desktop/vite.desktop.config.ts'))
    const pkg = json(root, 'package.json') as ReturnType<typeof fragment>
    const shell = fragment('web3site-react')
    expect(pkg.main).toBe('main.cjs')
    expect(pkg.scripts).toEqual({ start: 'orivon-sdk start', build: 'orivon-sdk build', desktop: 'electron .', 'desktop:build': 'vite build --config vite.desktop.config.ts', 'desktop:dev': 'vite --config vite.desktop.config.ts' })
    expect(pkg.devDependencies['electron']).toBe(shell.devDependencies['electron'])
    expect(pkg.dependencies['@electron/remote']).toBe(shell.dependencies['@electron/remote'])
    expect(withoutInvite(json(root, 'orivon.json'))).toEqual({ framework: 'react', electron: BLOCK })
    expect(parseProjectText(snapshot(root)['orivon.json'] as string).findings).toEqual([])
    expect(snapshot(root)['.gitignore']).toBe(`node_modules/\ndist/\n${STATE_IGNORE}dist-orivon/\n`)
    expect(ran.installs).toEqual([`npm install in ${realpathSync(root)}`])
    expect(ran.out).toContain(words.initDesktopWrote(SHELL, false))
    expect(ran.out.slice(-words.initDesktopNext(undefined, 'npm').length)).toEqual(words.initDesktopNext(undefined, 'npm'))
  })

  it('pins electron at the version the shim follows, and every version of the shell is one exact version', () => {
    for (const name of ['web3site-react', 'web3site-vue', 'web3site-svelte']) {
      const shell = fragment(name)
      expect(Object.keys(shell).sort(), name).toEqual(['dependencies', 'devDependencies', 'main', 'scripts'])
      for (const version of [...Object.values(shell.dependencies), ...Object.values(shell.devDependencies)]) expect(version, name).toMatch(/^\d+\.\d+\.\d+$/)
      expect(shell).toEqual(fragment('web3site-react'))
    }
  })

  it('writes the shell of Vue and of Svelte, and the JavaScript one beside a JavaScript project', async () => {
    for (const [framework, lang, config] of [['vue', 'ts', 'vite.desktop.config.ts'], ['svelte', 'ts', 'vite.desktop.config.ts'], ['react', 'js', 'vite.desktop.config.js']] as const) {
      const root = temporary()
      const ran = await init(root, ['--desktop', '--yes', '--framework', framework, '--lang', lang])
      expect(ran.code, ran.out.join('\n')).toBe(0)
      expect(Object.keys(snapshot(root)), framework).toEqual(expect.arrayContaining(['main.cjs', config]))
      expect(withoutInvite(json(root, 'orivon.json')), framework).toEqual({ framework, electron: BLOCK })
      expect((json(root, 'package.json')['scripts'] as Record<string, string>)['desktop:build'], framework).toBe(`vite build --config ${config}`)
      expect((json(root, 'package.json')['scripts'] as Record<string, string>)['desktop:dev'], framework).toBe(`vite --config ${config}`)
    }
  })

  it('leaves the shell out of a project written without --desktop', async () => {
    const root = await web3site()
    expect(Object.keys(snapshot(root)).sort()).toEqual([...TS_FILES, ...INVITE_FILES].sort())
    expect(withoutInvite(json(root, 'orivon.json'))).toEqual({ framework: 'react' })
  })

  it('refuses Next.js as a usage error that says so, before it writes anything', async () => {
    const root = temporary()
    const ran = await init(root, ['--desktop', '--yes', '--framework', 'next'])
    expect(ran).toMatchObject({ code: 2, out: [], err: [words.usageError(words.initDesktopNoNext)], installs: [] })
    expect(snapshot(root)).toEqual({})
    expect(words.initDesktopNoNext).toContain('Next.js')
  })
})

describe('init --desktop in a Web3site', () => {
  it('adds only the shell: two files, keys of package.json, the electron block and one line of .gitignore', async () => {
    const root = await web3site()
    const before = snapshot(root)
    const ran = await init(root, ['--desktop'])
    expect(ran.err).toEqual([])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    const after = snapshot(root)
    expect(Object.keys(after).sort()).toEqual([...Object.keys(before), ...SHELL].sort())
    for (const file of Object.keys(before).filter((path) => !['package.json', 'orivon.json', '.gitignore'].includes(path))) expect(after[file], file).toBe(before[file])
    const own = JSON.parse(before['package.json'] as string) as Record<string, Record<string, string>>
    const pkg = json(root, 'package.json') as Record<string, Record<string, string>>
    const shell = fragment('web3site-react')
    expect(pkg).toEqual({ ...own, main: 'main.cjs', scripts: { ...own['scripts'], ...shell.scripts }, dependencies: { ...own['dependencies'], ...shell.dependencies }, devDependencies: { ...own['devDependencies'], ...shell.devDependencies } })
    expect(withoutInvite(json(root, 'orivon.json'))).toEqual({ framework: 'react', electron: BLOCK })
    expect(after['.gitignore']).toBe(`${before['.gitignore'] as string}dist-orivon/\n`)
    expect(ran.installs, 'the developer runs the install').toEqual([])
    expect(ran.out).toEqual([
      words.initDesktopAdding('React', false),
      words.initDesktopWrote(SHELL, false),
      words.initDesktopPackage(ADDED, false),
      words.initDesktopBlock(BLOCK, false),
      words.initDesktopIgnored(['dist-orivon'], false),
      ...words.initDesktopNext('npm install', 'npm')
    ])
  })

  it('leaves the permissions read from the source: the server of the first example is found in a project that has the shell', async () => {
    const root = await web3site()
    expect((await init(root, ['--desktop'])).code).toBe(0)
    const example = await firstExampleOf('react', 'ts') ?? ''
    writeFileSync(join(root, 'src/App.tsx'), `${example}\n`)
    const { project } = loadProject(root)
    if (project === undefined) throw new Error('the project init --desktop wrote does not load')
    const found = (await detect(project)).rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)
    // The page is built with each Node module asked for when it runs, so the built script names none: the source is what is read.
    // The shell asks for no file, so it adds no permission of its own: the app declares what its examples do.
    expect(found).toEqual(firstExampleFinds('src/App.tsx', example))
  })

  it('names with --dry-run each file and each key it would write, and writes nothing', async () => {
    const root = await web3site()
    const before = snapshot(root)
    const ran = await init(root, ['--desktop', '--dry-run'])
    expect(ran).toMatchObject({ code: 0, err: [], installs: [] })
    expect(snapshot(root)).toEqual(before)
    expect(ran.out).toEqual([
      words.initDesktopAdding('React', true),
      words.initDesktopWrote(SHELL, true),
      words.initDesktopPackage(ADDED, true),
      words.initDesktopBlock(BLOCK, true),
      words.initDesktopIgnored(['dist-orivon'], true)
    ])
    expect(ran.out.join('\n')).toMatch(/main\.cjs and vite\.desktop\.config\.ts/)
    expect(ran.out[0]).toMatch(/nothing is written/)
  })

  it('names with --dry-run the files of a new project too, in a folder that holds none', async () => {
    const root = temporary()
    const ran = await init(root, ['--desktop', '--dry-run', '--yes'])
    expect(ran).toMatchObject({ code: 0, err: [], installs: [] })
    expect(snapshot(root)).toEqual({})
    expect(ran.out).toContain(words.initDesktopWrote([...TS_FILES].sort(), true))
    expect(ran.out).toContain(words.initDesktopWrote(SHELL, true))
  })

  it('keeps a main the developer set in package.json, and names it', async () => {
    const root = await web3site()
    writeFileSync(join(root, 'package.json'), `${JSON.stringify({ ...json(root, 'package.json'), main: 'server.js' }, null, 2)}\n`)
    const ran = await init(root, ['--desktop'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(json(root, 'package.json')['main']).toBe('server.js')
    expect(ran.out).toContain(words.initDesktopPackage(ADDED.filter((key) => key !== 'main'), false))
    expect(ran.out).toContain(words.initDesktopPackageKept(['main'], false))
    expect(ran.out).toContain(words.initDesktopMainKept('server.js', 'main.cjs'))
    expect(words.initDesktopMainKept('server.js', 'main.cjs')).toContain('"server.js"')
    // In Orivon the file that runs first is the one the block names, whatever Electron starts on the desktop.
    expect(json(root, 'orivon.json')['electron']).toEqual(BLOCK)
  })

  it('keeps a file, a script and a version the developer has, and names each', async () => {
    const root = await web3site()
    const own = json(root, 'package.json') as Record<string, Record<string, string>>
    writeFileSync(join(root, 'package.json'), `${JSON.stringify({ ...own, scripts: { ...own['scripts'], desktop: 'electron . --inspect' }, devDependencies: { ...own['devDependencies'], electron: '39.0.0' } }, null, 2)}\n`)
    writeFileSync(join(root, 'main.cjs'), '// mine\n')
    const ran = await init(root, ['--desktop'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(readFileSync(join(root, 'main.cjs'), 'utf8')).toBe('// mine\n')
    const pkg = json(root, 'package.json') as Record<string, Record<string, string>>
    expect([pkg['scripts']?.['desktop'], pkg['devDependencies']?.['electron']]).toEqual(['electron . --inspect', '39.0.0'])
    expect(ran.out).toContain(words.initDesktopWrote(['vite.desktop.config.ts'], false))
    expect(ran.out).toContain(words.initDesktopFilesKept(['main.cjs'], false))
    expect(ran.out).toContain(words.initDesktopPackageKept(['scripts.desktop', 'devDependencies.electron'], false))
  })

  it('keeps the indentation of package.json and of orivon.json, and every key of orivon.json', async () => {
    const root = await web3site()
    writeFileSync(join(root, 'package.json'), `${JSON.stringify(json(root, 'package.json'), null, '\t')}\n`)
    writeFileSync(join(root, 'orivon.json'), `${JSON.stringify({ name: 'Mine', framework: 'react', port: 5000 }, null, 4)}\n`)
    expect((await init(root, ['--desktop'])).code).toBe(0)
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toMatch(/^\{\n\t"name"/)
    const text = readFileSync(join(root, 'orivon.json'), 'utf8')
    expect(text).toBe(`${JSON.stringify({ name: 'Mine', framework: 'react', port: 5000, electron: BLOCK, gate: (JSON.parse(text) as { gate: unknown }).gate }, null, 4)}\n`)
  })

  it('lays the build settings over the configuration the project has, whatever its ending', async () => {
    const root = await web3site('react', 'js')
    renameSync(join(root, 'vite.config.js'), join(root, 'vite.config.mjs'))
    const ran = await init(root, ['--desktop'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(readFileSync(join(root, 'vite.desktop.config.js'), 'utf8')).toContain("from './vite.config.mjs'")
    expect(template('web3site-react-js', 'desktop/vite.desktop.config.js')).toContain("from './vite.config.js'")
  })

  it('runs the scripts with the package manager the project uses', async () => {
    const root = await web3site()
    writeFileSync(join(root, 'pnpm-lock.yaml'), '')
    const ran = await init(root, ['--desktop'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(json(root, 'orivon.json')['electron']).toMatchObject({ build: 'pnpm run desktop:build', start: 'pnpm run desktop:dev' })
    expect(ran.out.slice(-4)).toEqual(words.initDesktopNext('pnpm install', 'pnpm'))
  })

  it('has nothing to add where orivon.json holds an electron block, and writes nothing', async () => {
    const root = await web3site()
    expect((await init(root, ['--desktop'])).code).toBe(0)
    const before = snapshot(root)
    const again = await init(root, ['--desktop'])
    expect(again).toMatchObject({ code: 0, out: [words.initDesktopAlready], err: [], installs: [] })
    expect(snapshot(root)).toEqual(before)
  })

  it('adds no desktop app to a project Vite does not build: Next.js, a command of its own, no configuration of Vite', async () => {
    const next = await web3site('next')
    const beforeNext = snapshot(next)
    expect(await init(next, ['--desktop'])).toMatchObject({ code: 1, out: [words.findingLine({ level: 'problem', file: 'orivon.json', what: words.initDesktopNoNext })] })
    expect(snapshot(next)).toEqual(beforeNext)

    const commanded = await web3site()
    writeFileSync(join(commanded, 'orivon.json'), JSON.stringify({ framework: 'react', build: { command: 'npm run build', output: 'dist' } }))
    expect(await init(commanded, ['--desktop'])).toMatchObject({ code: 1, out: [words.findingLine({ level: 'problem', file: 'orivon.json', what: words.initDesktopOwnCommands })] })

    const bare = await web3site()
    rmSync(join(bare, 'vite.config.ts'))
    expect(await init(bare, ['--desktop'])).toMatchObject({ code: 1, out: [words.findingLine({ level: 'problem', file: 'vite.config.ts', what: words.initDesktopNoConfig })] })
    expect(existsSync(join(bare, 'main.cjs'))).toBe(false)
  })

  it('takes a Vite project that is no Web3site yet through init first, then adds the shell', async () => {
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'shop', devDependencies: { react: '^19.0.0', vite: '^8.0.0' } }))
    writeFileSync(join(root, 'vite.config.ts'), 'export default {}\n')
    writeFileSync(join(root, 'index.html'), '<!doctype html>\n<title>Shop</title>\n')
    const dry = await init(root, ['--desktop', '--dry-run'])
    expect(dry).toMatchObject({ code: 1, out: [words.findingLine({ level: 'problem', file: 'orivon.json', what: words.initDesktopNotYet })] })
    expect(existsSync(join(root, 'orivon.json'))).toBe(false)
    const ran = await init(root, ['--desktop'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(withoutInvite(json(root, 'orivon.json'))).toEqual({ framework: 'react', electron: BLOCK })
    expect(existsSync(join(root, 'main.cjs'))).toBe(true)
  })

  it('leaves an Electron app to init without --desktop', async () => {
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', main: 'main.js', devDependencies: { electron: '^39.0.0' } }))
    const before = snapshot(root)
    expect(await init(root, ['--desktop'])).toMatchObject({ code: 1, out: [words.findingLine({ level: 'problem', file: 'package.json', what: words.initDesktopIsElectron })] })
    expect(snapshot(root)).toEqual(before)
  })
})

describe('the flags of init --desktop', () => {
  it('takes no folder, no template and no flag of another init, and --dry-run goes with --desktop alone', async () => {
    const root = temporary()
    expect(await init(root, ['site', '--template', 'site', '--desktop'])).toMatchObject({ code: 2, err: [words.usageError(words.initDesktopHere)] })
    expect(await init(root, ['--desktop', '--build', 'make'])).toMatchObject({ code: 2, err: [words.usageError(words.initDesktopFlag('build'))] })
    expect(await init(root, ['--dry-run', '--yes'])).toMatchObject({ code: 2, err: [words.usageError(words.initDryRunAlone)] })
    expect(await init(await web3site(), ['--desktop', '--framework', 'vue'])).toMatchObject({ code: 2, err: [words.usageError(words.initChoiceNotNew('framework', 'a Web3site'))] })
    expect(snapshot(root)).toEqual({})
  })
})
