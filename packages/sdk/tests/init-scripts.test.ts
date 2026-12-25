// `init` in a project writes the project's own script, run by the package manager the project shows, as the build and dev
// command when a script of package.json runs the row's command; the scripts below are the ones each framework's own tool wrote
// into a new project. A command given by a flag, and a row no script runs as the row writes it, stay as they were. A framework the SDK
// builds itself (Vite, Next.js) gets no command, so none of its scripts is written.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isFields } from '../src/findings.ts'
import { parseProjectText } from '../src/project.ts'
import type { ProjectSettings } from '../src/project.ts'
import { main } from '../src/main.ts'
import { packageManagerOf, runScript, scriptRunning } from '../src/project-scripts.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { textWithoutInvite } from './init-invite-support.ts'

/** A project folder holding the package.json given and the empty files named. */
function projectOf (pkg: Record<string, unknown>, files: readonly string[] = []): string {
  const root = temporary()
  writeFileSync(join(root, 'package.json'), JSON.stringify(pkg))
  for (const file of files) writeFileSync(join(root, file), '')
  return root
}

async function init (root: string, argv: string[] = []): Promise<{ code: number, out: string[], err: string[] }> {
  const out: string[] = []
  const err: string[] = []
  const code = await main(['init', ...argv], { cwd: root, env: { PATH: '/nonexistent' }, out: (line) => out.push(line), err: (line) => err.push(line) })
  return { code, out, err }
}

const configOf = (root: string): ProjectSettings => {
  const parsed = parseProjectText(readFileSync(join(root, 'orivon.json'), 'utf8'))
  expect(parsed.findings).toEqual([])
  return parsed.settings as ProjectSettings
}

describe('the package manager a project shows', () => {
  it('is the one package.json names, whatever the lock file says', () => {
    expect(packageManagerOf({ packageManager: 'pnpm@9.15.0+sha512.abc' }, ['yarn.lock'])).toBe('pnpm')
    expect(packageManagerOf({ packageManager: 'yarn@4.1.0' }, ['pnpm-lock.yaml'])).toBe('yarn')
    expect(packageManagerOf({ packageManager: 'bun@1.1.0' }, [])).toBe('bun')
    expect(packageManagerOf({ packageManager: 'npm@11.19.1' }, ['yarn.lock'])).toBe('npm')
  })

  it('is the one whose lock file the project holds, else npm', () => {
    expect(packageManagerOf({}, ['pnpm-lock.yaml'])).toBe('pnpm')
    expect(packageManagerOf({}, ['yarn.lock'])).toBe('yarn')
    expect(packageManagerOf({}, ['bun.lock'])).toBe('bun')
    expect(packageManagerOf({}, ['bun.lockb'])).toBe('bun')
    expect(packageManagerOf({}, ['package-lock.json'])).toBe('npm')
    expect(packageManagerOf({}, ['package.json', 'src/pnpm-lock.yaml'])).toBe('npm')
    expect(packageManagerOf({}, [])).toBe('npm')
  })

  it('is read from the lock file when packageManager names none this command knows, or is not text', () => {
    expect(packageManagerOf({ packageManager: 'deno@2.0.0' }, ['yarn.lock'])).toBe('yarn')
    expect(packageManagerOf({ packageManager: 7 }, ['pnpm-lock.yaml'])).toBe('pnpm')
    expect(packageManagerOf({ packageManager: '' }, [])).toBe('npm')
  })

  it('runs a script as `<manager> run <script>`', () => {
    expect(['npm', 'pnpm', 'yarn', 'bun'].map((manager) => runScript(manager as 'npm', 'build'))).toEqual(['npm run build', 'pnpm run build', 'yarn run build', 'bun run build'])
  })
})

describe('the script that runs a command', () => {
  const BUILD = ['build', 'generate']

  it('is one whose text holds the command as a command of its own: alone, or among others joined by &&, ||, ; or |', () => {
    for (const text of ['vite build', 'tsc -b && vite build', 'rimraf dist; vite build', 'vite build || true', 'vite build | tee build.log', 'tsc -b  &&   vite\tbuild  ', 'vite build && node post.mjs']) {
      expect(scriptRunning({ scripts: { build: text } }, 'vite build', BUILD), text).toBe('build')
    }
  })

  it('is none when the command is only part of what a script runs: other flags, another program, a longer name', () => {
    for (const text of ['vite build --watch', 'echo vite build', 'avite build', 'vite builder', 'vite', 'vite --mode build', 'vite build:x', 'node -e "vite build"']) {
      expect(scriptRunning({ scripts: { build: text } }, 'vite build', BUILD), text).toBeUndefined()
    }
    expect(scriptRunning({ scripts: { build: 'parcel build index.html' } }, 'parcel build index.html --public-url ./', BUILD)).toBeUndefined()
    expect(scriptRunning({}, 'vite build', BUILD)).toBeUndefined()
    expect(scriptRunning({ scripts: 'vite build' }, 'vite build', BUILD)).toBeUndefined()
    expect(scriptRunning({ scripts: { build: 7 } }, 'vite build', BUILD)).toBeUndefined()
  })

  it('is the one with the usual name, in the order the names are given, else the first in the file', () => {
    const both = { scripts: { 'build:site': 'vite build', generate: 'vite build', build: 'vite build' } }
    expect(scriptRunning(both, 'vite build', BUILD)).toBe('build')
    expect(scriptRunning({ scripts: { 'build:site': 'vite build', generate: 'vite build' } }, 'vite build', BUILD)).toBe('generate')
    expect(scriptRunning({ scripts: { release: 'vite build', 'build:site': 'vite build' } }, 'vite build', BUILD)).toBe('release')
    const dev = ['dev', 'start', 'develop', 'serve']
    expect(scriptRunning({ scripts: { serve: 'vite', start: 'vite', develop: 'vite' } }, 'vite', dev)).toBe('start')
  })

  it('is never a script whose name a shell would read as more than a name', () => {
    expect(scriptRunning({ scripts: { 'build site': 'vite build', 'a;b': 'vite build', '-x': 'vite build' } }, 'vite build', BUILD)).toBeUndefined()
    expect(scriptRunning({ scripts: { 'build site': 'vite build', 'build:site': 'vite build' } }, 'vite build', BUILD)).toBe('build:site')
  })
})

/** What each framework's own tool wrote into a new project, for the frameworks `build` and `start` run by their commands: its scripts and what shows the framework, and the script of each that `init` takes with the command the row has for it. */
const MADE_BY_THE_TOOL: Record<string, { pkg: Record<string, unknown>, files?: string[], build: [script: string, runs: string], dev: [script: string, runs: string] }> = {
  'SvelteKit (sv create)': {
    pkg: { name: 'svelte', devDependencies: { '@sveltejs/kit': '^3.4.1', vite: '^8.4.0' }, scripts: { dev: 'vite dev', build: 'vite build', preview: 'vite preview', prepare: "svelte-kit sync || echo ''", check: 'svelte-kit sync && svelte-check --tsconfig ./tsconfig.json' } },
    build: ['build', 'vite build'],
    dev: ['dev', 'vite dev']
  },
  'Nuxt (nuxi init)': {
    pkg: { name: 'nuxt', dependencies: { nuxt: '^4.0.0' }, scripts: { build: 'nuxt build', dev: 'nuxt dev', generate: 'nuxt generate', preview: 'nuxt preview', postinstall: 'nuxt prepare' } },
    build: ['generate', 'nuxt generate'],
    dev: ['dev', 'nuxt dev']
  },
  'Astro (create astro)': {
    pkg: { name: 'astro', dependencies: { astro: '^5.0.0' }, scripts: { dev: 'astro dev', build: 'astro build', preview: 'astro preview', astro: 'astro' } },
    build: ['build', 'astro build'],
    dev: ['dev', 'astro dev']
  },
  'Angular (ng new)': {
    pkg: { name: 'angular', packageManager: 'npm@11.19.1', scripts: { ng: 'ng', start: 'ng serve', build: 'ng build', watch: 'ng build --watch --configuration development', test: 'ng test' } },
    files: ['angular.json'],
    build: ['build', 'ng build'],
    dev: ['start', 'ng serve']
  }
}

/** What the tools of the frameworks the SDK builds itself wrote into a new project: init writes the framework and takes none of these scripts. */
const BUILT_BY_THE_SDK: Record<string, Record<string, unknown>> = {
  'Vite React (create-vite react-ts)': { name: 'react', devDependencies: { vite: '^8.4.0' }, scripts: { dev: 'vite', build: 'tsc -b && vite build', lint: 'oxlint', preview: 'vite preview' } },
  'Vite Vue (create-vite vue)': { name: 'vue', devDependencies: { vite: '^8.4.0' }, scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' } },
  'Next.js (create-next-app)': { name: 'next', dependencies: { next: '16.0.0' }, scripts: { dev: 'next dev', build: 'next build', start: 'next start', lint: 'eslint' } }
}

describe('init in a project of a framework the SDK builds itself', () => {
  it.each(Object.entries(BUILT_BY_THE_SDK))('writes the framework of %s and none of its scripts: build runs Vite or Next.js, not the project\'s build script, so its type check is not run', async (_name, pkg) => {
    const root = projectOf(pkg)
    const ran = await init(root)
    expect(ran.err).toEqual([])
    expect(ran.code).toBe(0)
    expect(textWithoutInvite(readFileSync(join(root, 'orivon.json'), 'utf8'))).toBe(`${JSON.stringify({ framework: isFields(pkg['dependencies']) && 'next' in pkg['dependencies'] ? 'next' : 'vite' }, null, 2)}\n`)
    expect(ran.out.some((line) => line.startsWith('build: ') || line.startsWith('start: ') || line.includes('package.json script'))).toBe(false)
  })
})

describe('init in a project a framework\'s own tool made', () => {
  it.each(Object.entries(MADE_BY_THE_TOOL))('writes the scripts of %s through npm, and says so', async (_name, made) => {
    const root = projectOf(made.pkg, made.files)
    const ran = await init(root)
    expect(ran.err).toEqual([])
    expect(ran.code).toBe(0)
    const config = configOf(root)
    expect(config.build?.command).toBe(`npm run ${made.build[0]}`)
    expect(config.start?.command).toBe(`npm run ${made.dev[0]}`)
    expect(ran.out).toContain(words.initBuildLine(`npm run ${made.build[0]}`, config.build?.output ?? '', { name: made.build[0], runs: made.build[1] }))
    expect(ran.out).toContain(words.initDevLine(`npm run ${made.dev[0]}`, config.start?.url ?? '', { name: made.dev[0], runs: made.dev[1] }))
  })

  it('takes the package manager the project shows: packageManager, then the lock file, else npm', async () => {
    const pkg = { name: 'app', dependencies: { astro: '5' }, scripts: { dev: 'astro dev', build: 'astro build' } }
    const named = projectOf({ ...pkg, packageManager: 'pnpm@9.15.0' })
    await init(named)
    expect(configOf(named).build?.command).toBe('pnpm run build')
    expect(configOf(named).start?.command).toBe('pnpm run dev')
    const yarn = projectOf(pkg, ['yarn.lock'])
    await init(yarn)
    expect(configOf(yarn).build?.command).toBe('yarn run build')
    const bun = projectOf(pkg, ['bun.lock'])
    await init(bun)
    expect(configOf(bun).start?.command).toBe('bun run dev')
    const npm = projectOf(pkg, ['package-lock.json'])
    await init(npm)
    expect(configOf(npm).build?.command).toBe('npm run build')
  })

  it('takes the script with the usual name when several run the command, else the first in the file', async () => {
    const usual = projectOf({ name: 'app', dependencies: { astro: '5' }, scripts: { 'build:all': 'astro build', build: 'astro build', 'dev:lan': 'astro dev', start: 'astro dev', dev: 'astro dev' } })
    await init(usual)
    expect(configOf(usual).build?.command).toBe('npm run build')
    expect(configOf(usual).start?.command).toBe('npm run dev')
    const unusual = projectOf({ name: 'app', dependencies: { astro: '5' }, scripts: { 'site:build': 'astro build', 'site:dev': 'astro dev' } })
    await init(unusual)
    expect(configOf(unusual).build?.command).toBe('npm run site:build')
    expect(configOf(unusual).start?.command).toBe('npm run site:dev')
  })

  it('writes the row\'s own command, and says nothing of a script, when no script runs it as the row writes it', async () => {
    const root = projectOf({ name: 'app', devDependencies: { parcel: '2' }, scripts: { build: 'parcel build src/index.html', start: 'parcel src/index.html' } }, ['index.html'])
    const ran = await init(root)
    expect(configOf(root).build?.command).toBe('parcel build index.html')
    expect(configOf(root).start?.command).toBe('parcel serve index.html')
    expect(ran.out).toContain(words.initBuildLine('parcel build index.html', 'dist'))
    expect(ran.out.some((line) => line.includes('package.json script'))).toBe(false)
    const own = projectOf({ name: 'app', devDependencies: { parcel: '2' }, scripts: { build: 'parcel build index.html' } }, ['index.html'])
    await init(own)
    expect(configOf(own).build?.command).toBe('npm run build')
    expect(configOf(own).start?.command).toBe('parcel serve index.html')
  })

  it('lets --build and --dev win over both, and prints their lines as it always did', async () => {
    const root = projectOf({ name: 'app', devDependencies: { vite: '1' }, scripts: { dev: 'vite', build: 'vite build' } })
    const ran = await init(root, ['--build', 'make site', '--dev', 'make serve'])
    expect(configOf(root).build?.command).toBe('make site')
    expect(configOf(root).start?.command).toBe('make serve')
    expect(ran.out).toContain(words.initBuildLine('make site', 'dist'))
    expect(ran.out).toContain(words.initDevLine('make serve', 'http://localhost:5173'))
    const dev = projectOf({ name: 'app', devDependencies: { vite: '1' }, scripts: { dev: 'vite', build: 'vite build' } })
    await init(dev, ['--dev', 'make serve'])
    expect(configOf(dev).build?.command).toBe('npm run build')
    expect(configOf(dev).start?.command).toBe('make serve')
  })

  it('offers the build script of a project no row knows through the package manager the project shows', async () => {
    const root = projectOf({ name: 'app', scripts: { build: 'make site' } }, ['pnpm-lock.yaml'])
    const asked: string[] = []
    const answers = ['', 'web', '']
    const io = { cwd: root, env: { PATH: '/nonexistent' }, out: () => undefined, err: () => undefined, ask: async (question: string) => { asked.push(question); return answers.shift() } }
    expect(await main(['init'], io)).toBe(0)
    expect(asked[0]).toBe(words.initPrompt(words.initAskBuild, 'pnpm run build'))
    expect(configOf(root).build).toEqual({ command: 'pnpm run build', output: 'web' })
  })
})
