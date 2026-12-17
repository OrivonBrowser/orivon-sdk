// The Next.js adapter over a stand-in for Next: a `next` package whose program loads the project's configuration, listens
// where it is told and writes a static export, and says what a plan file tells it to. What the real Next.js does with what
// `withOrivon` adds is held by `next-real.test.ts`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { AdapterFailure } from '../src/adapters/failure.ts'
import { nextSettingsMissing } from '../src/adapters/next-check.ts'
import { nextAdapter } from '../src/adapters/next.ts'
import type { AdapterContext } from '../src/adapters/types.ts'
import { problem } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { folderOf, smallShim } from './adapter-support.ts'

const WITH_ORIVON = pathToFileURL(fileURLToPath(new URL('../src/adapters/next-config.ts', import.meta.url))).href
const wrapped = (settings: string): string => `import { withOrivon } from ${JSON.stringify(WITH_ORIVON)}\nexport default withOrivon(${settings})\n`

// The stand-in: it listens before it reads the configuration, as Next does, and answers once it has read it.
const PROGRAM = `#!/usr/bin/env node
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { createServer } = require('node:http')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')

const [command, ...rest] = process.argv.slice(2)
const cwd = process.cwd()
const plan = existsSync(join(cwd, 'plan.json')) ? JSON.parse(readFileSync(join(cwd, 'plan.json'), 'utf8')) : {}
writeFileSync(join(cwd, 'ran.json'), JSON.stringify({ command, rest, shim: process.env.ORIVON_SHIM_ROOT, mode: process.env.NODE_ENV }))

async function settings () {
  const file = ['next.config.mjs', 'next.config.js'].map((name) => join(cwd, name)).find((path) => existsSync(path))
  const config = file === undefined ? {} : (await import(pathToFileURL(file).href)).default
  for (const line of plan.says ?? []) console.log(line)
  if (plan.exit !== undefined) {
    for (const line of plan.errors ?? []) console.error(line)
    process.exit(plan.exit)
  }
  return config
}

async function main () {
  if (command === 'build') {
    const config = await settings()
    console.log('   \\u25B2 Next.js 16.0.0 (Turbopack)')
    console.log('')
    if (config.output === 'export') {
      const out = join(cwd, config.distDir ?? 'out')
      mkdirSync(join(out, '_next'), { recursive: true })
      writeFileSync(join(out, 'index.html'), '<!doctype html><title>built by the stand-in</title>')
    }
    console.log(' \\u2713 Compiled successfully')
    return
  }
  const host = rest[rest.indexOf('-H') + 1]
  const port = Number(rest[rest.indexOf('-p') + 1])
  let ready
  const server = createServer((request, response) => {
    void ready.then(() => {
      response.statusCode = request.url === '/' ? 200 : 404
      response.end(request.url === '/' ? 'page of the stand-in' : '')
    })
  })
  server.listen(port, host, () => {
    console.log('   - Local:         http://' + host + ':' + String(port))
    console.log('   - Network:       http://' + host + ':' + String(port))
    ready = new Promise((resolve) => setTimeout(resolve, 150)).then(settings).then(() => { console.log('\\u001B[?25h\\n \\u001B[32m\\u2713\\u001B[39m Ready in 5ms') })
  })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
`

const FILES = {
  'orivon.json': '{ "framework": "next" }',
  'package.json': '{ "name": "acme-shop", "version": "1.0.0" }',
  'next.config.mjs': wrapped("{ output: 'export' }"),
  'app/page.tsx': "'use client'\nexport default function Page () { return null }\n",
  'node_modules/next/package.json': '{ "name": "next", "version": "16.0.0", "bin": { "next": "./dist/bin/next" } }',
  'node_modules/next/dist/bin/next': PROGRAM
}

interface Plan { says?: string[], errors?: string[], exit?: number }

function nextProject (files: Readonly<Record<string, string>> = FILES, plan?: Plan): Project {
  const dir = folderOf(plan === undefined ? files : { ...files, 'plan.json': JSON.stringify(plan) })
  return loadProject(dir).project as Project
}

function contextOf (project: Project, mode: 'start' | 'build', shim: string): AdapterContext & { lines: string[] } {
  const lines: string[] = []
  return { project, mode, shim, log: (line) => { lines.push(line) }, lines }
}

const ranOf = (project: Project): unknown => JSON.parse(readFileSync(join(project.dir, 'ran.json'), 'utf8'))

describe('the Next.js adapter', () => {
  const shim = smallShim()

  async function findingsOf (run: Promise<unknown>): Promise<Finding[]> {
    const failed = await run.then(() => undefined, (error: unknown) => error)
    expect(failed).toBeInstanceOf(AdapterFailure)
    return (failed as AdapterFailure).findings
  }
  const built = (files: Readonly<Record<string, string>>, plan?: Plan): Promise<Finding[]> => findingsOf(nextAdapter.build(contextOf(nextProject(files, plan), 'build', shim)))

  it('builds the project through its own Next.js and gives the static export as .orivon/raw', async () => {
    const project = nextProject()
    const ctx = contextOf(project, 'build', shim)
    const { rawDir } = await nextAdapter.build(ctx)
    expect(rawDir).toBe(join(project.stateDir, 'raw'))
    expect(readFileSync(join(rawDir, 'index.html'), 'utf8')).toContain('built by the stand-in')
    expect(existsSync(join(project.dir, 'out'))).toBe(false)
    expect(ctx.lines[0]).toBe('> Next.js 16.0.0 build')
    expect(ctx.lines).toContain(' ✓ Compiled successfully')
    expect(ctx.lines).not.toContain('')
    expect(ranOf(project)).toEqual({ command: 'build', rest: [], shim, mode: 'production' })
  }, 30_000)

  it('says after a build that it kept trailingSlash: false as the configuration sets it, and says nothing of a configuration that sets true or none', async () => {
    const lines = async (settings: string): Promise<string[]> => {
      const ctx = contextOf(nextProject({ ...FILES, 'next.config.mjs': wrapped(settings) }), 'build', shim)
      await nextAdapter.build(ctx)
      return ctx.lines
    }
    const kept = await lines("{ output: 'export', trailingSlash: false }")
    expect(kept.at(-1)).toBe(words.adaptersNextFlat)
    expect(kept.filter((line) => line === words.adaptersNextFlat)).toHaveLength(1)
    for (const settings of ["{ output: 'export' }", "{ output: 'export', trailingSlash: true }"]) expect(await lines(settings), settings).not.toContain(words.adaptersNextFlat)
  }, 30_000)

  it('puts each build in place of the last one, and reads the folder a configuration names for its export', async () => {
    const project = nextProject({ ...FILES, 'next.config.mjs': wrapped("{ output: 'export', distDir: 'site' }") })
    mkdirSync(join(project.stateDir, 'raw'), { recursive: true })
    writeFileSync(join(project.stateDir, 'raw/stale.html'), 'left by the last build')
    const { rawDir } = await nextAdapter.build(contextOf(project, 'build', shim))
    expect(existsSync(join(rawDir, 'index.html'))).toBe(true)
    expect(existsSync(join(rawDir, 'stale.html'))).toBe(false)
    expect(existsSync(join(project.dir, 'site'))).toBe(false)
  }, 30_000)

  it('ends with one finding for a project that has no Next.js installed', async () => {
    const { 'node_modules/next/package.json': _package, 'node_modules/next/dist/bin/next': _program, ...without } = FILES
    expect(await built(without)).toEqual([problem('package.json', words.adaptersNoNext)])
  })

  it('checks the project before Next.js runs, in a build and a start: each setting it lacks is one problem, as the check names it, and Next.js never runs', async () => {
    const { 'next.config.mjs': _config, ...without } = FILES
    const cases: Readonly<Record<string, string>>[] = [{ ...FILES, 'next.config.mjs': "export default { output: 'export' }\n" }, { ...FILES, 'next.config.mjs': wrapped('{}') }, without]
    for (const files of cases) {
      const config = files['next.config.mjs'] ?? 'no configuration'
      for (const mode of ['build', 'start'] as const) {
        const project = nextProject(files)
        const lacks = await nextSettingsMissing(project)
        expect(lacks.length, config).toBeGreaterThan(0)
        expect(await findingsOf(nextAdapter[mode](contextOf(project, mode, shim))), `${mode} ${config}`).toEqual(lacks)
        expect(existsSync(join(project.dir, 'ran.json')), 'Next.js ran').toBe(false)
      }
    }
    expect(await nextSettingsMissing(nextProject({ ...FILES, 'next.config.mjs': wrapped('{}') }))).toEqual([problem('next.config.mjs:2', words.adaptersNextNoExport)])
  }, 30_000)

  it('names no Next.js installed beside the settings the project lacks, all in one run', async () => {
    const { 'node_modules/next/package.json': _package, 'node_modules/next/dist/bin/next': _program, ...without } = FILES
    const project = nextProject({ ...without, 'next.config.mjs': wrapped('{}') })
    expect(await findingsOf(nextAdapter.build(contextOf(project, 'build', shim)))).toEqual([problem('package.json', words.adaptersNoNext), ...await nextSettingsMissing(project)])
  })

  it('ends with one finding for a configuration that does not call withOrivon around its export, or writes no static export, where the check could not tell', async () => {
    const unused = `import { withOrivon } from ${JSON.stringify(WITH_ORIVON)}\nexport const unused = withOrivon\nexport default { output: 'export' }\n`
    expect(await built({ ...FILES, 'next.config.mjs': unused })).toEqual([problem('next.config.mjs', words.adaptersNextNotWrapped)])
    expect(await built({ ...FILES, 'next.config.mjs': wrapped("{ output: process.env['NO_SUCH_SETTING'] }") })).toEqual([problem('next.config.mjs', words.adaptersNextNoExport)])
  }, 30_000)

  it('ends with one finding that names the server-only feature a static export refuses, in Next\'s own words', async () => {
    const rendered = 'Route /server with `dynamic = "error"` couldn\'t be rendered statically because it used `cookies()`. See more info here: https://nextjs.org/docs/app/building-your-application/rendering/static-and-dynamic#dynamic-rendering'
    expect(await built(FILES, { exit: 1, errors: ['Error occurred prerendering page "/server". Read more: https://nextjs.org/docs/messages/prerender-error', `Error: ${rendered}`, '    at stack (file.js:1:1)', 'Export encountered an error on /server/page: /server, exiting the build.'] }))
      .toEqual([problem('orivon.json', words.adaptersFailed('Next.js', rendered))])
    expect(await built(FILES, { exit: 1, errors: ['', '> Server Actions are not supported with static export.', 'Read more: https://nextjs.org/docs/app/building-your-application/deploying/static-exports#unsupported-features'] }))
      .toEqual([problem('orivon.json', words.adaptersFailed('Next.js', 'Server Actions are not supported with static export.'))])
  }, 30_000)

  it('says what to do when the build id is read from a commit and the folder has none', async () => {
    expect(await built(FILES, { exit: 1, errors: ['fatal: not a git repository (or any of the parent directories): .git', '', '> Build error occurred', 'Error: Command failed: git rev-parse HEAD', 'fatal: not a git repository (or any of the parent directories): .git', '    at stack (file.js:1:1)'] }))
      .toEqual([problem('next.config.mjs', words.adaptersNextNoCommit)])
  }, 30_000)

  it('names a built-in the shim has no module for with the file that imports it, as either bundler reports it', async () => {
    const wanted = [problem('app/page.tsx', words.adaptersUnmapped('node:cluster'))]
    const turbopack = (file: string): string[] => ['', '> Build error occurred', 'Error: Turbopack build failed with 1 error:', file, 'Error: Code generation for chunk item errored', `An error occurred while generating the chunk item [project]/${file.slice(2)} [app-client] (ecmascript)`, '', 'Caused by:', '- the chunking context (unknown) does not support external modules (request: node:cluster)']
    expect(await built(FILES, { exit: 1, errors: turbopack('./app/page.tsx') })).toEqual(wanted)
    expect(await built(FILES, { exit: 1, errors: ['Failed to compile.', '', './app/page.tsx', `Module not found: ${words.adaptersUnmapped('node:cluster')}`, '', 'https://nextjs.org/docs/messages/module-not-found', '', '> Build failed because of webpack errors'] })).toEqual(wanted)
    // Turbopack names the file from its root, which is a folder above the project when a lock file is there.
    const project = nextProject()
    writeFileSync(join(project.dir, 'plan.json'), JSON.stringify({ exit: 1, errors: turbopack(`./${basename(project.dir)}/app/page.tsx`) }))
    expect(await findingsOf(nextAdapter.build(contextOf(project, 'build', shim)))).toEqual(wanted)
  }, 30_000)

  it('carries the lines under a reason that ends with a colon, and says so when Next.js ends and gives none', async () => {
    expect(await built(FILES, { exit: 1, errors: ['> Build error occurred', 'Error: Turbopack build failed with 1 errors:', './app/page.tsx:9:1', 'Parsing ecmascript source code failed', '  7 | broken'] }))
      .toEqual([problem('app/page.tsx', words.adaptersFailed('Next.js', 'Turbopack build failed with 1 errors: ./app/page.tsx:9:1 Parsing ecmascript source code failed'))])
    expect(await built(FILES, { exit: 3 })).toEqual([problem('orivon.json', words.adaptersFailed('Next.js', words.adaptersEnded(3)))])
  }, 30_000)

  it('starts the project\'s own dev server on this computer alone, at a free port, and stops it when it is closed', async () => {
    const project = nextProject()
    const ctx = contextOf(project, 'start', shim)
    const started = await nextAdapter.start(ctx)
    try {
      expect(started.upstream).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
      expect(await (await fetch(`${started.upstream}/`)).text()).toBe('page of the stand-in')
      expect(ranOf(project)).toEqual({ command: 'dev', rest: ['-H', '127.0.0.1', '-p', new URL(started.upstream).port], shim, mode: 'development' })
      // Without the colours and the cursor a terminal is sent, and without the line that held nothing else.
      expect(ctx.lines).toContain(' ✓ Ready in 5ms')
      expect(ctx.lines.filter((line) => line.includes('\u001B') || line.trim() === '')).toEqual([])
      // Next's own address is not the one to open: the SDK's is, and says so itself.
      expect(ctx.lines.filter((line) => line.includes('http://'))).toEqual([])
    } finally {
      await started.close()
    }
    await expect(fetch(`${started.upstream}/`)).rejects.toThrow()
  }, 30_000)

  it('stops the dev server and ends with one finding when the configuration does not call withOrivon around its export', async () => {
    const project = nextProject({ ...FILES, 'next.config.mjs': `import { withOrivon } from ${JSON.stringify(WITH_ORIVON)}\nexport const unused = withOrivon\nexport default { output: 'export' }\n` })
    expect(await findingsOf(nextAdapter.start(contextOf(project, 'start', shim)))).toEqual([problem('next.config.mjs', words.adaptersNextNotWrapped)])
    const { rest } = ranOf(project) as { rest: string[] }
    await expect(fetch(`http://127.0.0.1:${rest[3] as string}/`)).rejects.toThrow()
  }, 30_000)

  it('ends with Next\'s own reason when the dev server ends before it answers', async () => {
    const project = nextProject(FILES, { exit: 1, errors: ["Error: Cannot find module 'left-pad'", '    at stack (file.js:1:1)'] })
    expect(await findingsOf(nextAdapter.start(contextOf(project, 'start', shim)))).toEqual([problem('orivon.json', words.adaptersFailed('Next.js', "Cannot find module 'left-pad'"))])
  }, 30_000)
})
