// docs/build/frameworks.mdx held to the SDK: each setting row is present in the template `init` writes for its framework, each
// block of code is what that template holds and compiles, and each row of "Other frameworks" is a row the SDK knows.
import { spawnSync } from 'node:child_process'
import type { SpawnSyncReturns } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { withOrivon } from '../src/adapters/next-config.ts'
import { walkSite } from '../src/bundle/walk.ts'
import { detect } from '../src/detect/index.ts'
import { permissionsBlock } from '../src/detect/table.ts'
import { problem } from '../src/findings.ts'
import { answerRequest, holdSite } from '../src/preview/answer.ts'
import { loadProject } from '../src/project.ts'
import { FRAMEWORKS } from '../src/frameworks.ts'
import { SDK_VERSION } from '../src/version.ts'
import * as words from '../src/words.ts'
import { smallShim } from './adapter-support.ts'
import { builtInsLoaded, builtTemplate, checkedTemplate, compilerIssues, fixturePackage, installedTemplate, lineOf, orivonSdkFile, templateNeeds, withPackages, withShim } from './docs-pages-checks.ts'
import { lineHolding, svelteHeldInState, vueHeldIn } from './detect-cells-fixtures.ts'
import { ANGULAR_PROJECT } from './docs-pages-fixtures.ts'
import { NAVIGATION, at, detected, freePort, getAs, holds, pageOf, plainSite, projectOf, rowAt, runCli, templateText, templateWith, treeOf, whilePreviewing, writeFolder } from './docs-pages-support.ts'

// A build here takes a minute where the computer is busy or slow: the limit only catches a hang.
vi.setConfig({ testTimeout: 300_000 })

const page = await pageOf('frameworks')
/** The first example of the Web3sites page in `framework` and `lang`: a component that runs a server held in a plain variable. */
const firstApp = async (framework: string, lang: string | null): Promise<string> =>
  (await pageOf('web3sites')).fences.find((fence) => fence.variant?.example === 'FirstApp' && fence.variant.framework === framework && fence.variant.lang === lang)?.body ?? ''
const FIRST_VUE = await firstApp('vue', 'ts')
/** `frameworks.mdx:<line>` of the line that matches `needle`. */
const where = (needle: RegExp): string => lineOf('frameworks', needle)
/** The text of the call of `name` in `text`, from its name to the parenthesis that closes it; '' when there is none. */
function callOf (text: string, name: string): string {
  const start = text.indexOf(`${name}(`)
  if (start === -1) return ''
  let depth = 0
  for (let at = start + name.length; at < text.length; at += 1) {
    if (text[at] === '(') depth += 1
    if (text[at] === ')' && --depth === 0) return text.slice(start, at + 1)
  }
  return ''
}
/** The cleanup a mount hook returns, '' when it returns none. */
const returned = (_body: string, mount: string): string => (mount.includes('return () =>') ? mount.slice(mount.lastIndexOf('return () =>')) : '')
/** Where each framework's examples open a server, and where they close it: the mount hook, and the cleanup it returns or the hook that runs at unmount. */
const LIFECYCLE: Readonly<Record<string, { mount: string, cleanup: (body: string, mount: string) => string }>> = {
  react: { mount: 'useEffect', cleanup: returned },
  next: { mount: 'useEffect', cleanup: returned },
  vue: { mount: 'onMounted', cleanup: (body) => callOf(body, 'onUnmounted') },
  svelte: { mount: 'onMount', cleanup: returned }
}
/** The pages of the build section, whose examples a row reads. */
const PAGES = ['web3sites', 'frameworks', 'port-an-app', 'orivon-functions', 'supported-functions']
const rowsUnder = (heading: string) => {
  const found = page.tables.find((table) => table.heading === heading)
  if (found === undefined) throw new Error(`frameworks.mdx has no table under ${heading}`)
  return found
}
const block = (title: string) => {
  const found = page.fences.find((fence) => fence.title === title)
  if (found === undefined) throw new Error(`frameworks.mdx has no block titled ${title}`)
  return found
}
const lines = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter((line) => line !== '')
const holdsLines = (template: string, wanted: string[]): void => {
  const have = new Set(lines(template))
  expect(wanted.filter((line) => !have.has(line))).toEqual([])
}
/** The effects of a component's text that open something and have no `return` after the call that opens it. */
const effectsWithoutCleanup = (text: string): string[] => text.split('useEffect(').slice(1).filter((effect) => /\b(listen|connect|createServer|WebSocket|addEventListener|setInterval)\b/.test(effect) && !/\breturn\b/.test(effect)).map((effect) => effect.split('\n')[0] ?? '')

describe('Five rules for any framework', () => {
  const rule4 = page.inlineCode.find((code) => code.text === '.gz')
  if (rule4 === undefined) throw new Error('frameworks.mdx names no .gz in its rules')

  holds(`${at(rule4)} \`build\` merges what it can: a Vite page with a style sheet in two of its chunks and a small image ships one style sheet and no image file`, withShim('aliases', async () => {
    const dir = writeFolder({
      'orivon.json': '{ "framework": "vite", "gate": "off" }\n',
      'package.json': '{ "name": "acme-shop", "version": "1.0.0", "type": "module" }\n',
      'index.html': '<!doctype html>\n<html><head><title>t</title></head><body><script type="module" src="/src/main.js"></script></body></html>\n',
      'src/main.js': "import './main.css'\nimport logo from './logo.png'\ndocument.title = logo\nwindow.later = () => import('./later.js')\n",
      'src/later.js': "import './later.css'\nexport const later = 1\n",
      'src/main.css': 'body { color: red }\n',
      'src/later.css': '.later { color: blue }\n',
      'src/logo.png': 'p'.repeat(6000)
    })
    mkdirSync(join(dir, 'node_modules'))
    symlinkSync(join(REPO_ROOT, 'node_modules/vite'), join(dir, 'node_modules/vite'), 'junction')
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    const shipped = Object.keys(treeOf(join(dir, 'dist')))
    expect(shipped.filter((path) => path.endsWith('.css'))).toHaveLength(1)
    expect(shipped.filter((path) => path.endsWith('.png'))).toEqual([])
  }))

  holds(`${at(rule4)} with Vite, an image or a font that a component imports goes into the file that loads it when it is under 16 KiB, and is a file of its own when it is over`, withShim('aliases', async () => {
    const dir = writeFolder({
      'orivon.json': '{ "framework": "vite", "gate": "off" }\n',
      'package.json': '{ "name": "acme-shop", "version": "1.0.0", "type": "module" }\n',
      'index.html': '<!doctype html>\n<html><head><title>t</title></head><body><script type="module" src="/src/main.js"></script></body></html>\n',
      'src/main.js': "import './fonts.css'\nimport small from './small.woff2'\nimport large from './large.woff2'\ndocument.title = small + large\n",
      'src/fonts.css': "@font-face { font-family: s; src: url('./css-small.woff2') }\n@font-face { font-family: l; src: url('./css-large.woff2') }\n",
      'src/small.woff2': 's'.repeat(6000),
      'src/css-small.woff2': 'c'.repeat(6000),
      'src/large.woff2': 'L'.repeat(20_000),
      'src/css-large.woff2': 'C'.repeat(20_000)
    })
    mkdirSync(join(dir, 'node_modules'))
    symlinkSync(join(REPO_ROOT, 'node_modules/vite'), join(dir, 'node_modules/vite'), 'junction')
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    const shipped = Object.entries(treeOf(join(dir, 'dist'))).filter(([path]) => path.endsWith('.woff2')).map(([, text]) => text.length)
    expect(shipped.sort()).toEqual([20_000, 20_000])
  }))

  holds(`${at(rule4)} \`build\` leaves out a pre-compressed file beside its plain file, with one warning that counts them, and keeps one with none, with a warning that names it`, async () => {
    const dir = writeFolder({
      ...plainSite('document.title = "notes"\n'),
      'main.js.gz': 'compressed',
      'main.js.br': 'compressed',
      'data/notes.json.br': 'compressed'
    })
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    expect(Object.keys(treeOf(join(dir, 'dist'))).filter((path) => /\.(?:gz|br)$/.test(path))).toEqual(['data/notes.json.br'])
    expect(run.lines).toContain(`warning .orivon/raw: ${words.buildPrecompressedTwins(2)}`)
    expect(run.lines).toContain(`warning .orivon/raw/data/notes.json.br: ${words.buildPrecompressedAlone('notes.json')}`)
  })
})

describe('Route with the hash', () => {
  holds(`${where(/^\*\*3\. Route with the hash\./)} a route written as a path has no file of its own, and under preview it is answered with the site's first page; a host that only looks for a file by that name has none to give`, async () => {
    const dir = writeFolder(plainSite('document.title = "inbox"\n'))
    expect((await runCli(dir, ['build'])).code).toBe(0)
    const dist = treeOf(join(dir, 'dist'))
    expect(Object.keys(dist).filter((path) => path.startsWith('inbox'))).toEqual([])
    await whilePreviewing(dir, async (port) => {
      expect(await getAs(port, '/inbox/42', NAVIGATION)).toEqual({ status: 200, text: dist['index.html'] })
    })
  })
})

describe('Open things once', () => {
  holds(`${where(/^\*\*2\. Open things once\.\*\*/)} the examples open what they open in the framework's mount hook, and close it in the cleanup`, async () => {
    const fences = new Map((await Promise.all(PAGES.map(pageOf))).flatMap((one) => one.fences).filter((fence) => fence.variant !== null && fence.body.includes('.listen(')).map((fence) => [at(fence), fence]))
    expect(fences.size).toBeGreaterThan(0)
    const wrong = [...fences.values()].flatMap((fence) => {
      const lifecycle = LIFECYCLE[fence.variant?.framework ?? '']
      if (lifecycle === undefined) return [`${at(fence)}: no lifecycle for ${fence.variant?.framework ?? ''}`]
      const mount = callOf(fence.body, lifecycle.mount)
      const opens = fence.body.split('.listen(').length - 1
      return [
        ...(mount.split('.listen(').length - 1 === opens ? [] : [`${at(fence)}: a server opens outside ${lifecycle.mount}`]),
        ...(/\.close\(\)/.test(lifecycle.cleanup(fence.body, mount)) ? [] : [`${at(fence)}: nothing closes it in the cleanup`])
      ]
    })
    expect(wrong).toEqual([])
  })
})

describe('React', () => {
  const table = rowsUnder('React')
  const main = block('src/main.tsx')

  holds(`${rowAt(table, 0)} \`init\` writes a Vite project, and the template routes with createHashRouter, never createBrowserRouter`, () => {
    expect(JSON.parse(templateText('react', 'package.json'))).toMatchObject({ devDependencies: { vite: expect.any(String) } })
    const router = templateText('react', 'src/main.tsx')
    expect(router).toContain('createHashRouter')
    expect(router).not.toContain('createBrowserRouter')
  })

  holds(`${rowAt(table, 1)} every effect of the template that opens something has a cleanup`, () => {
    const files = treeOf(join(REPO_ROOT, 'templates/web3site-react'))
    expect(Object.keys(files).filter((path) => /\.tsx$/.test(path)).flatMap((path) => effectsWithoutCleanup(files[path] as string).map((effect) => `${path}: ${effect}`))).toEqual([])
    expect(files['src/App.tsx']).toContain('useEffect(')
  })

  holds(`${rowAt(table, 1)} the template runs in Strict Mode, which mounts each component twice while you develop`, () => {
    expect(templateText('react', 'src/main.tsx')).toMatch(/<StrictMode>|<React\.StrictMode>/)
  })

  holds(`${at(main)} the template's src/main.tsx holds the block's import, its router and its provider`, () => {
    holdsLines(templateText('react', 'src/main.tsx'), [lines(main.body)[0] as string, 'const router = createHashRouter([', '<RouterProvider router={router} />'])
  })

  holds(`${at(main)} the block is TypeScript the compiler parses`, async () => {
    expect(await compilerIssues(writeFolder({}), 'src/main.tsx', main.body)).toEqual([])
  })

  const server = block('src/server.ts')
  holds(`${at(server)} the module-level server is TypeScript the compiler parses`, async () => {
    expect(await compilerIssues(writeFolder({}), 'src/server.ts', server.body)).toEqual([])
  })
  holds(`${at(server)} detection reads the module-level server as net.tcp.listen on local 8080`, async () => {
    const found = await detected({ ...plainSite("import './server.ts'\n", 'src/main.ts'), 'src/server.ts': server.body })
    expect(found.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`}`)).toEqual(['net.tcp.listen.local 8080'])
  })
  holds(`${at(server)} the module-level server accepts its own hot update, so Vite runs its dispose when the file changes: Vite's module graph holds src/server.ts as self-accepting, and does not for the block without its accept line`, async () => {
    const vite = await import(pathToFileURL(join(REPO_ROOT, 'node_modules/vite/dist/node/index.js')).href) as typeof import('vite')
    const accepts = async (body: string): Promise<boolean | undefined> => {
      const dir = writeFolder({ 'src/main.ts': "import './server.ts'\n", 'src/server.ts': body })
      const dev = await vite.createServer({ root: dir, configFile: false, logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true } })
      try {
        await dev.transformRequest('/src/server.ts')
        return (await dev.moduleGraph.getModuleByUrl('/src/server.ts'))?.isSelfAccepting
      } finally {
        await dev.close()
      }
    }
    expect(server.body).toContain('import.meta.hot?.dispose(() => server.close())')
    expect(await accepts(server.body)).toBe(true)
    expect(await accepts(server.body.split('\n').filter((line) => !line.includes('hot?.accept()')).join('\n'))).not.toBe(true)
  })
})

describe('Next.js', () => {
  const table = rowsUnder('Next.js')
  const config = block('next.config.ts')
  const SETTINGS = ["output: 'export'", 'images: { unoptimized: true }', 'generateBuildId', 'withOrivon(']

  for (const [index, row] of table.rows.entries()) {
    if (index < 4) {
      holds(`${rowAt(table, index)} the template's next.config.ts has \`${row[0]?.replace(/`/g, '') ?? ''}\``, () => {
        expect(templateText('next', 'next.config.ts')).toContain(SETTINGS[index] as string)
      })
    } else {
      holds(`${rowAt(table, index)} each Next example of the pages, among them those that import a Node or Electron module, begins with 'use client', and so does the template's page`, async () => {
        const examples = (await Promise.all(PAGES.map(pageOf))).flatMap((one) => one.fences).filter((fence) => fence.variant?.framework === 'next')
        expect(examples.filter((fence) => /from '(?:node:|electron)/.test(fence.body)).length).toBeGreaterThan(0)
        expect(examples.filter((fence) => !/^'use client'\n/.test(fence.body)).map((fence) => `${fence.file}:${String(fence.line)}`)).toEqual([])
        expect(templateText('next', 'app/page.tsx')).toMatch(/^'use client'\n/)
      })
    }
  }

  holds(`${rowAt(table, 1)} withOrivon sets images: { unoptimized: true } in a static export whose config names no image loader, and leaves a loader of the config's own`, () => {
    const project = writeFolder({ 'package.json': '{ "name": "shop" }' })
    const imagesOf = (written: Record<string, unknown>): unknown => withOrivon(written, { shim: smallShim(), project })['images']
    expect(imagesOf({ output: 'export' })).toEqual({ unoptimized: true })
    expect(imagesOf({ output: 'export', images: { loader: 'custom', loaderFile: './image-loader.ts' } })).toEqual({ loader: 'custom', loaderFile: './image-loader.ts' })
  })

  const routes = where(/^Next has no hash router\. It exports a folder for each route/)
  /** What Orivon answers for `path` at a site of `files`, whose entry is `index.html`, asked of the decision its loader makes (the one `preview` uses), as a page load asks. */
  const answerOf = (files: Readonly<Record<string, string>>, path: string): string => {
    const walked = walkSite(writeFolder(files))
    expect(walked.problems).toEqual([])
    const answer = answerRequest(holdSite(walked.files, 'index.html'), `http://127.0.0.1:4781${path}`, new Headers(NAVIGATION))
    if (answer.status === 404) return '404'
    return `${String(answer.status)} ${answer.status === 302 ? answer.location : answer.file.relative}`
  }
  holds(`${routes} withOrivon sets trailingSlash: true in a static export whose config sets none, and leaves the one the config sets`, () => {
    const project = writeFolder({ 'package.json': '{ "name": "shop" }' })
    const slashOf = (written: Record<string, unknown>): unknown => withOrivon(written, { shim: smallShim(), project })['trailingSlash']
    expect(slashOf({ output: 'export' })).toBe(true)
    expect(slashOf({ output: 'export', trailingSlash: false })).toBe(false)
    expect(slashOf({ output: 'export', trailingSlash: true })).toBe(true)
  })

  holds(`${routes} Next exports a folder for each route (/about is about/index.html), which Orivon opens at /about and /about/; with trailingSlash: false a route is the file about.html, which Orivon opens at /about.html only`, withPackages(templateNeeds('next', true), async () => {
    const ABOUT = 'export default function About() {\n  return <p>ABOUT-ROUTE</p>\n}\n'
    const home = templateText('next', 'app/page.tsx')
    const folder = await builtTemplate('next', null, 'app/page.tsx', home, { 'app/about/page.tsx': ABOUT })
    expect(folder.code, folder.text).toBe(0)
    expect(folder.files['about/index.html']).toContain('ABOUT-ROUTE')
    expect(folder.files['about.html']).toBeUndefined()
    expect(['/about/', '/about', '/about.html'].map((path) => answerOf(folder.files, path))).toEqual(['200 about/index.html', '302 /about/', '404'])

    const file = await builtTemplate('next', null, 'app/page.tsx', home, { 'app/about/page.tsx': ABOUT, 'next.config.ts': config.body.replace("output: 'export',", "output: 'export',\n  trailingSlash: false,") })
    expect(file.code, file.text).toBe(0)
    expect(file.files['about.html']).toContain('ABOUT-ROUTE')
    expect(file.files['about/index.html']).toBeUndefined()
    expect(file.text, 'what build says of the setting it kept').toContain(words.adaptersNextFlat)
    expect(folder.text).not.toContain(words.adaptersNextFlat)
    expect(['/about.html', '/about', '/about/'].map((path) => answerOf(file.files, path))).toEqual(['200 about.html', '200 index.html', '200 index.html'])
  }), 600_000)

  const handlers = where(/^Route handlers \(`app\/api`\).*apart from a `GET` route handler marked `export const dynamic = 'force-static'`, which it writes as a file\./)
  const built = (extra: Record<string, string>): ReturnType<typeof builtTemplate> => builtTemplate('next', null, 'app/page.tsx', templateText('next', 'app/page.tsx'), extra)
  const HANDLER = "export function GET() {\n  return Response.json({ hello: 'world' })\n}\n"
  holds(`${handlers} a route handler needs a server, so the export refuses it, apart from a GET handler marked export const dynamic = 'force-static', which it writes as a file`, withPackages(templateNeeds('next', true), async () => {
    const plain = await built({ 'app/api/hello/route.ts': HANDLER })
    expect(plain.code, 'a GET handler with no setting').not.toBe(0)
    const dynamic = await built({ 'app/api/hello/route.ts': `export const dynamic = 'force-dynamic'\n\n${HANDLER}` })
    expect(dynamic.code, 'a GET handler marked force-dynamic').not.toBe(0)
    const fixed = await built({ 'app/api/hello/route.ts': `export const dynamic = 'force-static'\n\n${HANDLER}` })
    expect(fixed.code, fixed.text).toBe(0)
    expect(JSON.parse(fixed.files['api/hello'] ?? 'null')).toEqual({ hello: 'world' })
  }), 600_000)

  holds(`${handlers} a server action, cookies() and headers() need a server, so the export refuses each`, withPackages(templateNeeds('next', true), async () => {
    const action = await built({ 'app/act/page.tsx': "async function act() {\n  'use server'\n}\n\nexport default function Page() {\n  return <form action={act}><button>go</button></form>\n}\n" })
    expect(action.code, 'a server action').not.toBe(0)
    expect(action.text).toContain('Server Actions are not supported with static export')
    const request = await builtTemplate('next', null, 'app/page.tsx', "import { cookies, headers } from 'next/headers'\n\nexport default async function Page() {\n  const jar = await cookies()\n  const list = await headers()\n  return <p>{jar.size} {list.get('accept')}</p>\n}\n")
    expect(request.code, 'cookies() and headers()').not.toBe(0)
    expect(request.text).toMatch(/cookies\(\)/)
  }), 600_000)

  holds(`${handlers} middleware needs a server, so the export leaves it out`, withPackages(templateNeeds('next', true), async () => {
    const middleware = await built({ 'middleware.ts': "import { NextResponse } from 'next/server'\n\nexport function middleware() {\n  return NextResponse.next()\n}\n" })
    expect(middleware.code, middleware.text).toBe(0)
    expect(Object.keys(middleware.files).filter((path) => /middleware|proxy/.test(path))).toEqual([])
  }), 600_000)

  const existing = where(/^In a project that existed before `init`, `build` and `start` check it first/)
  holds(`${existing} in a Next.js project that existed before init, build and start stop before Next.js runs, with one line for each setting the build needs that is still missing, naming the file and the line to add`, async () => {
    const dir = writeFolder({
      'package.json': JSON.stringify({ name: 'notes', version: '0.1.0', dependencies: { next: '16.5.1' }, scripts: { dev: 'next dev', build: 'next build' } }),
      'next.config.ts': 'import type { NextConfig } from "next";\n\nconst nextConfig: NextConfig = {\n  /* config options here */\n};\n\nexport default nextConfig;\n',
      'app/page.tsx': "'use client'\n\nimport { readFileSync } from 'fs'\n\nexport default function Page() {\n  return <pre>{readFileSync('notes.txt', 'utf8')}</pre>\n}\n"
    })
    const init = await runCli(dir, ['init'])
    expect(init.code, init.text).toBe(0)
    const lacks = [
      problem('next.config.ts:7', words.adaptersNextWrap('nextConfig', false)),
      problem('next.config.ts:3', words.adaptersNextNoExport),
      problem('package.json', words.adaptersNextNoSdk(SDK_VERSION, 'next.config.ts'))
    ]
    expect(init.lines).toContain(words.initNextMissing(3, ['next.config.ts', 'package.json']))
    expect(words.adaptersNextWrap('nextConfig', false)).toContain("export default withOrivon(nextConfig), with import { withOrivon } from 'orivon-sdk/next' at the top")
    for (const command of ['build', 'start']) {
      const run = await runCli(dir, [command])
      expect(run.code, run.text).toBe(1)
      // No Next.js is installed here, which is named beside the settings, before Next.js would run.
      expect(run.lines.filter((line) => line.startsWith('problem ')), command).toEqual([problem('package.json', words.adaptersNoNext), ...lacks].map(words.findingLine))
    }
  })

  holds(`${at(config)} the template's next.config.ts holds every line of the block`, () => {
    holdsLines(templateText('next', 'next.config.ts'), lines(config.body))
  })

  holds(`${at(config)} the block is TypeScript the compiler parses`, async () => {
    expect(await compilerIssues(writeFolder({}), 'next.config.ts', config.body)).toEqual([])
  })

  holds(`${at(config)} orivon-sdk exports withOrivon from orivon-sdk/next`, async () => {
    const next = await import(pathToFileURL(orivonSdkFile('./next')).href) as Record<string, unknown>
    expect(next['withOrivon']).toBeTypeOf('function')
  })

  // Rows that build with Next itself, which a unit test cannot install: they run where ORIVON_SDK_FIXTURE_MODULES names a
  // node_modules that holds next, react, react-dom and their types, and are skipped elsewhere.
  holds(`${at(config)} the block, as the template's next.config.ts, type-checks`, withPackages(templateNeeds('next', true), async () => {
    expect(await checkedTemplate('next', null, 'next.config.ts', config.body)).toBeUndefined()
  }), 300_000)

  holds(`${at(config)} the block, as the template's next.config.ts, builds the template`, withPackages(templateNeeds('next', true), async () => {
    const built = await builtTemplate('next', null, 'next.config.ts', config.body)
    expect(built.code, built.text).toBe(0)
    expect(Object.keys(built.files)).toContain('index.html')
  }), 300_000)

  const nodePage = async (): Promise<string> => (await pageOf('web3sites')).fences.find((fence) => fence.variant?.example === 'NodeModules' && fence.variant.framework === 'next')?.body ?? ''
  holds(`${rowAt(table, 2)} with generateBuildId returning your commit, in a folder with no commit build stops and says so: the template's own page builds with a commit and stops without one`, withPackages(templateNeeds('next', true), async () => {
    const dir = await installedTemplate('next', null, 'next.config.ts', config.body)
    const built = await runCli(dir, ['build'], undefined, 280_000)
    expect(built.code, built.text).toBe(0)
    rmSync(join(dir, '.git'), { recursive: true, force: true })
    const stopped = await runCli(dir, ['build'], undefined, 280_000)
    expect(stopped.code, stopped.text).toBe(1)
    expect(stopped.lines).toContain(words.findingLine(problem('next.config.ts', words.adaptersNextNoCommit)))
  }), 600_000)

  holds(`${rowAt(table, 3)} without withOrivon, Next's own build stops at the page that imports a Node module; with it, the same page builds`, withPackages(templateNeeds('next', true), async () => {
    // Next's own program, the project's copy and in production mode, as the SDK's build runs it: the fixture's copy, run in the project, stops at the prerender of the page (`Cannot read properties of null (reading 'useContext')`).
    const build = (dir: string): SpawnSyncReturns<string> => spawnSync(process.execPath, [join(dir, 'node_modules/next/dist/bin/next'), 'build'], { cwd: dir, encoding: 'utf8', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production' } })
    const bare = await installedTemplate('next', null, 'app/page.tsx', await nodePage(), { 'next.config.ts': config.body.replace(/export default withOrivon\(nextConfig\)/, 'export default nextConfig') })
    const stopped = build(bare)
    expect(stopped.status, 'without withOrivon').not.toBe(0)
    expect(`${stopped.stdout}${stopped.stderr}`, 'without withOrivon, at the Node module').toMatch(/does not support external modules \(request: node:/)
    const wrapped = await installedTemplate('next', null, 'app/page.tsx', await nodePage())
    const built = build(wrapped)
    expect(built.status, `${built.stdout}${built.stderr}`).toBe(0)
  }), 300_000)

  const server = where(/^\*\*A Server Component runs on your computer, not the visitor's\.\*\*/)
  const SERVER_PAGE = "import { readFile } from 'node:fs/promises'\nimport Clock from './Clock'\n\nexport default async function Page() {\n  const note = await readFile('note.txt', 'utf8')\n  return <main><p>{note}</p><Clock /></main>\n}\n"
  const CLIENT = "'use client'\n\nimport net from 'node:net'\n\nexport default function Clock() {\n  net.connect(6667, 'irc.libera.chat')\n  return <p>ready</p>\n}\n"
  holds(`${server} code that runs for the person goes in a Client Component: detection reads the Node module a 'use client' file imports, and none a Server Component imports`, async () => {
    const dir = templateWith('next', null, 'app/page.tsx', SERVER_PAGE)
    writeFileSync(join(dir, 'app/Clock.tsx'), CLIENT)
    const found = await detect(projectOf(dir))
    expect([...new Set(found.uses.map((use) => `${use.module.replace(/^node:/, '')} ${use.file}`))]).toEqual(['net app/Clock.tsx'])
  })

  holds(`${server} a Server Component runs once, at build, on your computer: what its fs.readFile read is frozen into the page, its code is not shipped, and the Client Component's module is the shim's`, withPackages(templateNeeds('next', true), async () => {
    const built = await builtTemplate('next', null, 'app/page.tsx', SERVER_PAGE, { 'app/Clock.tsx': CLIENT, 'note.txt': 'NOTE-READ-AT-BUILD' })
    expect(built.code, built.text).toBe(0)
    expect(built.files['index.html']).toContain('NOTE-READ-AT-BUILD')
    const scripts = Object.entries(built.files).filter(([path]) => path.endsWith('.js'))
    expect(scripts.filter(([, text]) => text.includes('note.txt')).map(([path]) => path), 'the server code is not in a script').toEqual([])
    expect(scripts.some(([, text]) => text.includes('irc.libera.chat')), 'the client code is').toBe(true)
    expect(scripts.flatMap(([path, text]) => builtInsLoaded(text).map((name) => `${path} ${name}`))).toEqual([])
  }), 300_000)

  const nextProcess = where(/^In a Next page the global `process` is Next's own/)
  holds(`${nextProcess} in a Next page the global process is Next's own stand-in, with process.env and nextTick (read from the installed Next: its process polyfill takes the page's process when it has an env, else its own stand-in, which has both)`, withPackages(['next'], async () => {
    const next = fixturePackage('next') as string
    const polyfill = await import(pathToFileURL(join(next, 'dist/build/polyfills/process.js')).href) as { default: unknown }
    const standIn = await import(pathToFileURL(join(next, 'dist/compiled/process/browser.js')).href) as { default: { env: unknown, nextTick: unknown } }
    expect(standIn.default.env).toBeTypeOf('object')
    expect(standIn.default.nextTick).toBeTypeOf('function')
    expect(polyfill.default).toBeDefined()
    const wrapper = readFileSync(join(next, 'dist/build/polyfills/process.js'), 'utf8')
    expect(wrapper).toContain("require('next/dist/compiled/process')")
  }))
})

describe('Vue', () => {
  const table = rowsUnder('Vue')
  const router = block('src/router.ts')

  holds(`${rowAt(table, 0)} \`init\` writes a Vite project whose router uses createWebHashHistory(), never createWebHistory()`, () => {
    expect(JSON.parse(templateText('vue', 'package.json'))).toMatchObject({ devDependencies: { vite: expect.any(String) } })
    const text = templateText('vue', 'src/router.ts')
    expect(text).toContain('createWebHashHistory()')
    expect(text).not.toMatch(/createWebHistory\(/)
  })

  holds(`${rowAt(table, 1)} the template opens in onMounted and closes in onUnmounted`, () => {
    const text = templateText('vue', 'src/App.vue')
    expect(text).toContain('onMounted(')
    expect(text).toContain('onUnmounted(')
  })

  holds(`${rowAt(table, 2)} the template holds a server or socket in a plain variable or shallowRef, never ref or reactive`, () => {
    const text = templateText('vue', 'src/App.vue')
    expect(text).toMatch(/\b(?:server|socket)\b/i)
    expect(text).not.toMatch(/\b(?:server|socket)\w*\s*=\s*(?:ref|reactive)\(/i)
  })

  holds(`${at(router)} the template's src/router.ts holds the block's import, its router and its history`, () => {
    holdsLines(templateText('vue', 'src/router.ts'), [lines(router.body)[0] as string, 'export const router = createRouter({', 'history: createWebHashHistory(),'])
  })

  holds(`${at(router)} the template's src/router.ts holds every line of the block: the App route and the comment that says why the routes live after the #`, () => {
    holdsLines(templateText('vue', 'src/router.ts'), lines(router.body))
  })

  holds(`${rowAt(table, 2)} the template keeps a timer, as it keeps a server or a socket, in a plain variable that onMounted fills and onUnmounted clears, never in ref or reactive`, () => {
    const text = templateText('vue', 'src/App.vue')
    expect(text).toMatch(/\blet timer\b/)
    expect(text).toMatch(/timer = setInterval\(/)
    expect(text).toMatch(/clearInterval\(timer\)/)
    expect(text).not.toMatch(/\btimer\w*\s*=\s*(?:ref|reactive)\(/)
    expect(text).toContain('A timer, a server or a socket is held in a plain variable (or a shallowRef)')
  })

  holds(`${rowAt(table, 2)} a server held in a shallowRef, the holder the row recommends, is read by detection as one in a plain variable is: the first example with its server in a shallowRef declares port 8080 and the Permissions block names the line of the listen`, async () => {
    const held = vueHeldIn(FIRST_VUE, 'shallowRef')
    const read = async (text: string) => detect(projectOf(templateWith('vue', null, 'src/App.vue', text)))
    const found = await read(held)
    expect(found.capabilities).toMatchObject({ net: { tcp: { listen: { local: ['8080'] } } } })
    expect(found.warnings).toEqual([])
    const wanted = permissionsBlock((await read(FIRST_VUE)).rows).map((line) => line.replace(/:\d+$/, `:${String(lineHolding(held, '.listen('))}`))
    expect(wanted).toHaveLength(2)
    expect(permissionsBlock(found.rows)).toEqual(wanted)
  })
})

/** What `orivon()` of orivon-sdk/vite answers: the plugin a `plugins` list of Vite takes, and so does the `vite` option of Nuxt's and Astro's own configuration. */
async function vitePluginOf (): Promise<unknown> {
  const module = await import(pathToFileURL(orivonSdkFile('./vite')).href) as { orivon: () => unknown }
  return module.orivon()
}

/**
 * A fixture of `plugin-line/` as a project whose build and start are stand-ins that write `ran.txt` and the framework's output folder;
 * `page` replaces the page of a SvelteKit fixture where one is given.
 */
function pluginLineProject (name: string, output: string, page?: string): string {
  const files = treeOf(join(REPO_ROOT, 'packages/sdk/tests/fixtures/plugin-line', name))
  const settings = JSON.parse(files['orivon.json'] ?? '{}') as Record<string, unknown>
  return writeFolder({
    ...files,
    ...(page === undefined ? {} : { 'src/routes/+page.svelte': page }),
    'orivon.json': JSON.stringify({ ...settings, build: { command: 'node build.mjs', output }, start: { command: 'node dev.mjs', url: 'http://127.0.0.1:9' } }),
    'build.mjs': `import { mkdirSync, writeFileSync } from 'node:fs'\nmkdirSync(${JSON.stringify(output)}, { recursive: true })\nwriteFileSync(${JSON.stringify(`${output}/index.html`)}, '<!doctype html><title>t</title>')\nwriteFileSync('ran.txt', 'ran')\n`,
    'dev.mjs': "import { writeFileSync } from 'node:fs'\nwriteFileSync('ran.txt', 'ran')\n"
  })
}

describe('Svelte', () => {
  const heading = page.headings.find((candidate) => candidate.text === 'Svelte')

  holds(`${heading === undefined ? 'frameworks.mdx' : at(heading)} \`init\` writes a Svelte project on Vite, and the template opens in onMount and returns the cleanup from it`, () => {
    expect(JSON.parse(templateText('svelte', 'package.json'))).toMatchObject({ devDependencies: { vite: expect.any(String) } })
    const text = templateText('svelte', 'src/App.svelte')
    expect(text).toContain('onMount(')
    expect(text).toMatch(/onMount\([\s\S]*\breturn\b/)
  })

  holds(`${where(/^`init` writes a Svelte project on Vite, with no settings to change/)} a server a component opens in onMount and keeps in a $state, the variable Svelte 5 gives a component for what it keeps, is read by detection as one in a plain variable is: the first example with its server in a $state or a $state.raw declares port 8080, in TypeScript and in JavaScript, and the Permissions block names the line of the listen`, async () => {
    for (const [lang, language] of [['ts', null], ['js', 'js']] as const) {
      const plain = await firstApp('svelte', lang)
      const read = async (text: string) => detect(projectOf(templateWith('svelte', language, 'src/App.svelte', text)))
      for (const holder of ['$state', '$state.raw'] as const) {
        const held = svelteHeldInState(plain, lang, holder)
        const found = await read(held)
        expect(found.capabilities, `${lang} ${holder}`).toMatchObject({ net: { tcp: { listen: { local: ['8080'] } } } })
        expect(found.warnings).toEqual([])
        const wanted = permissionsBlock((await read(plain)).rows).map((line) => line.replace(/:\d+$/, `:${String(lineHolding(held, '.listen('))}`))
        expect(wanted).toHaveLength(2)
        expect(permissionsBlock(found.rows), `${lang} ${holder}`).toEqual(wanted)
      }
    }
  })

  // SvelteKit is not installed here: each row holds the page's sentence against the words `init` prints for the row of the table, by text.
  const lead = where(/^With SvelteKit 3, whose options go to `sveltekit\(\{ \.\.\. \}\)` in `vite\.config\.ts`/)
  const settings = rowsUnder('Svelte')
  const said = FRAMEWORKS.find((framework) => framework.id === 'sveltekit')

  holds(`${lead} the settings are the three that build together, in the file the SDK names: the static adapter, the hash router and a version name go to the options sveltekit({ ... }) takes in vite.config.ts, and no prerender line is among them`, () => {
    expect(settings.rows.map((cells) => cells[0])).toEqual(['`@sveltejs/adapter-static` in place of `adapter-auto`', "`router: { type: 'hash' }`", '`version: { name }` set to your commit'])
    expect(said?.staticSite).toBe(words.fwSveltekitStatic)
    expect(words.fwSveltekitStatic).toContain("use @sveltejs/adapter-static, which builds a static site, with router: { type: 'hash' } in the options sveltekit() takes in vite.config.ts (svelte.config.js before SvelteKit 3), and no export const prerender = true")
    expect(words.fwSveltekitRepeatable).toContain('set version: { name: ... } in the options sveltekit() takes in vite.config.ts')
  })

  holds(`${rowAt(settings, 1)} the hash router turns prerendering off and SvelteKit stops the build for export const prerender = true under it, a line the static adapter asks of the default router only: the words init prints say the same, with the error the adapter gives that router without it`, () => {
    expect(settings.rows[1]?.[1]).toBe("Rule 3. SvelteKit then prerenders nothing, and stops the build for `export const prerender = true`, which the static adapter asks of the default router")
    expect(words.fwSveltekitStatic).toContain('the hash router turns prerendering off and SvelteKit stops the build for that line under it; only with the default router does the adapter ask for it, in src/routes/+layout.ts (+layout.js in a JavaScript project; create the file when the project has none)')
    expect(words.fwSveltekitStatic).toContain('"all routes must be fully prerenderable"')
    expect(words.fwSveltekitRouting).toContain("router: { type: 'hash' } keeps the route after # (it turns server rendering and prerendering off, so export const prerender = true is an error with it); with the default router its prerendered pages")
  })

  holds(`${where(/^Node and Electron code belongs in `onMount` \(rule 2\)/)} with the hash router nothing in a component runs while the site is built, since SvelteKit prerenders no page: the words init prints say the router turns server rendering and prerendering off, and the Svelte template opens in onMount`, () => {
    expect(words.fwSveltekitRouting).toContain('(it turns server rendering and prerendering off,')
    expect(templateText('svelte', 'src/App.svelte')).toContain('onMount(')
  })

  holds(`${where(/^Add `plugins: \[orivon\(\)\]` before `sveltekit\(\)`/)} orivon comes from orivon-sdk/vite and is a plugin of Vite, which the plugins list of vite.config.ts takes`, withShim('aliases', async () => {
    expect(await vitePluginOf()).toMatchObject({ name: 'orivon', enforce: 'pre' })
  }))

  holds(`${where(/^Add `plugins: \[orivon\(\)\]` before `sveltekit\(\)`.*stops `build` and `start` without it, with a problem that names the line to add\.$/)} a page that imports a Node or Electron module stops build and start when the config has no plugins: [orivon()], with a problem that names the line to add, and the commands do not run; the same project whose page imports none builds`, async () => {
    const importing = pluginLineProject('sveltekit-without', 'build')
    for (const command of ['build', 'start']) {
      const run = await runCli(importing, [command], undefined, 300_000)
      expect(run.code, `${command}: ${run.text}`).toBe(1)
      expect(run.lines.find((line) => line.startsWith('problem ')), command).toContain("import { orivon } from 'orivon-sdk/vite' and put orivon() in the plugins of the config, before sveltekit()")
      expect(existsSync(join(importing, 'ran.txt')), `${command} ran the command`).toBe(false)
    }
    const quiet = pluginLineProject('sveltekit-without', 'build', '<p>No Node module here.</p>\n')
    const built = await runCli(quiet, ['build'], undefined, 300_000)
    expect(built.code, built.text).toBe(0)
    expect(existsSync(join(quiet, 'ran.txt'))).toBe(true)
  }, 120_000)
})

describe('Other frameworks', () => {
  const table = rowsUnder('Other frameworks')
  const anything = where(/^Anything that builds to a folder of static files can be a Web3site/)
  const PAGE = '<!doctype html><html><body><script type="module" src="./page.js"></script></body></html>'
  /** A project its own command builds: `build.mjs` writes the page into `out`, with a script made by `bundle`, a statement of the build script. */
  const commandProject = (bundle: string, source: string): Record<string, string> => ({
    'orivon.json': JSON.stringify({ build: { command: 'node build.mjs', output: 'out' } }),
    'package.json': '{ "name": "acme-shop", "version": "1.0.0", "type": "module" }\n',
    'src/page.js': source,
    'build.mjs': `import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'\nmkdirSync('out', { recursive: true })\nwriteFileSync('out/index.html', ${JSON.stringify(PAGE)})\n${bundle}\n`
  })
  const NODE_PAGE = "import net from 'node:net'\nimport { clipboard } from 'electron'\nwindow.reach = () => net.connect(6667, 'irc.libera.chat')\nwindow.copy = (text) => clipboard.writeText(text)\n"
  /** What `build` shipped of a project its own command builds: its exit code, what it printed, and the scripts of `dist`. */
  const shipped = async (files: Record<string, string>): Promise<{ code: number | null, text: string, scripts: Record<string, string> }> => {
    const dir = writeFolder(files)
    const run = await runCli(dir, ['build'], undefined, 120_000)
    const dist = existsSync(join(dir, 'dist')) ? treeOf(join(dir, 'dist')) : {}
    return { code: run.code, text: run.text, scripts: Object.fromEntries(Object.entries(dist).filter(([path]) => path.endsWith('.js') && !path.startsWith('orivon-gate/'))) }
  }

  holds(`${anything} a project whose own command builds a folder of static files is built into a Web3site: the command runs, and dist holds its files beside the manifest and the hash tree`, async () => {
    const dir = writeFolder(commandProject("writeFileSync('out/page.js', readFileSync('src/page.js', 'utf8'))", 'document.title = "notes"\n'))
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    expect(run.lines).toContain('> node build.mjs')
    expect(Object.keys(treeOf(join(dir, 'dist')))).toEqual(expect.arrayContaining(['index.html', 'page.js', '.well-known/orivon.json', '.well-known/orivon-ddoc.json']))
  })

  holds(`${anything} other builds cannot import a Node or Electron module: a page script a build without the plugin left importing node:fs stops \`build\`, named with its file`, async () => {
    const run = await shipped(commandProject("writeFileSync('out/page.js', readFileSync('src/page.js', 'utf8'))", "import fs from 'node:fs'\ndocument.title = String(fs.existsSync('a'))\n"))
    expect(run.code).toBe(1)
    expect(run.text).toContain(words.findingLine({ level: 'problem', file: 'out/page.js', what: words.buildBuiltinImported('node:fs', undefined) }))
  })

  holds(`${anything} when your own commands run Vite, as SvelteKit, Nuxt, Astro and React Router do, a config with no \`plugins: [orivon()]\` stops \`build\` and \`start\` before the commands run, naming the config, the line and the line to add; with the line they run`, async () => {
    const framework = { sveltekit: { config: 'vite.config.ts', output: 'build', line: 5 }, nuxt: { config: 'nuxt.config.ts', output: '.output/public', line: 1 }, astro: { config: 'astro.config.mjs', output: 'dist', line: 3 }, 'react-router': { config: 'vite.config.ts', output: 'build/client', line: 5 } }
    for (const [name, one] of Object.entries(framework)) {
      const project = (variant: string): string => pluginLineProject(`${name}-${variant}`, one.output)
      const without = project('without')
      for (const command of ['build', 'start']) {
        const run = await runCli(without, [command], undefined, 300_000)
        expect(run.code, `${name} ${command}: ${run.text}`).toBe(1)
        expect(run.lines.find((line) => line.startsWith('problem '))?.startsWith(`problem ${one.config}:${String(one.line)}: `), `${name} ${command}: ${run.text}`).toBe(true)
        expect(run.text, name).toContain("import { orivon } from 'orivon-sdk/vite'")
        expect(existsSync(join(without, 'ran.txt')), `${name} ${command} ran the command`).toBe(false)
      }
      const built = project('with')
      const run = await runCli(built, ['build'], undefined, 300_000)
      expect(run.code, `${name}: ${run.text}`).toBe(0)
      expect(existsSync(join(built, 'ran.txt')), `${name} built`).toBe(true)
    }
  }, 300_000)

  holds(`${anything} importing a Node or Electron module works with esbuild and orivon() from orivon-sdk/esbuild: the project's own build ships the page with the shim's modules in it`, withShim('aliases', async () => {
    const esbuild = pathToFileURL(join(REPO_ROOT, 'node_modules/esbuild-wasm/lib/main.js')).href
    const plugin = pathToFileURL(orivonSdkFile('./esbuild')).href
    const run = await shipped(commandProject(`const { default: esbuild } = await import(${JSON.stringify(esbuild)})\nconst { orivon } = await import(${JSON.stringify(plugin)})\nawait esbuild.build({ entryPoints: ['src/page.js'], bundle: true, format: 'esm', outfile: 'out/page.js', plugins: [orivon()] })`, NODE_PAGE))
    expect(run.code, run.text).toBe(0)
    expect(Object.values(run.scripts).some((text) => text.includes('irc.libera.chat')), 'the page is shipped').toBe(true)
    expect(Object.entries(run.scripts).flatMap(([path, text]) => builtInsLoaded(text).map((name) => `${path} ${name}`))).toEqual([])
  }))

  holds(`${anything} importing a Node or Electron module works with webpack and orivon() from orivon-sdk/webpack: the project's own build ships the page with the shim's modules in it`, withPackages(['webpack'], async () => {
    const webpack = pathToFileURL(join(fixturePackage('webpack') as string, 'lib/index.js')).href
    const plugin = pathToFileURL(orivonSdkFile('./webpack')).href
    const build = [
      `const { default: webpack } = await import(${JSON.stringify(webpack)})`,
      `const { orivon } = await import(${JSON.stringify(plugin)})`,
      "await new Promise((resolve, reject) => webpack({ mode: 'production', context: process.cwd(), entry: './src/page.js', output: { path: process.cwd() + '/out', filename: 'page.js' }, plugins: [orivon()] }, (error, stats) => (error || stats.hasErrors() ? reject(error ?? new Error(stats.toString())) : resolve())))"
    ].join('\n')
    const run = await shipped(commandProject(build, NODE_PAGE))
    expect(run.code, run.text).toBe(0)
    expect(Object.values(run.scripts).some((text) => text.includes('irc.libera.chat')), 'the page is shipped').toBe(true)
    expect(Object.entries(run.scripts).flatMap(([path, text]) => builtInsLoaded(text).map((name) => `${path} ${name}`))).toEqual([])
  }), 300_000)

  holds(`${anything} importing a Node or Electron module works with Vite and orivon() from orivon-sdk/vite: the project's own build ships the page with the shim's modules in it`, withShim('aliases', async () => {
    const vite = pathToFileURL(join(REPO_ROOT, 'node_modules/vite/dist/node/index.js')).href
    const plugin = pathToFileURL(orivonSdkFile('./vite')).href
    const build = [
      `const vite = await import(${JSON.stringify(vite)})`,
      `const { orivon } = await import(${JSON.stringify(plugin)})`,
      "await vite.build({ root: process.cwd(), configFile: false, logLevel: 'silent', plugins: [orivon()], build: { outDir: 'out', emptyOutDir: true, minify: false } })"
    ].join('\n')
    const files = { ...commandProject('', NODE_PAGE), 'index.html': '<!doctype html>\n<html><body><script type="module" src="/src/page.js"></script></body></html>\n', 'build.mjs': `${build}\n` }
    const run = await shipped(files)
    expect(run.code, run.text).toBe(0)
    expect(Object.values(run.scripts).some((text) => text.includes('irc.libera.chat')), 'the page is shipped').toBe(true)
    expect(Object.entries(run.scripts).flatMap(([path, text]) => builtInsLoaded(text).map((name) => `${path} ${name}`))).toEqual([])
  }), 120_000)

  holds(`${anything} the commands are named in orivon.json: build takes a command and the output folder, and start a command and the url it answers at`, () => {
    const dir = writeFolder({ 'orivon.json': JSON.stringify({ build: { command: 'node build.mjs', output: 'out' }, start: { command: 'node serve.mjs', url: 'http://127.0.0.1:5173' } }), 'package.json': '{ "name": "acme-shop", "version": "1.0.0" }\n' })
    const loaded = loadProject(dir)
    expect(loaded.findings.filter((finding) => finding.level === 'problem')).toEqual([])
    expect(loaded.project?.settings).toMatchObject({ build: { command: 'node build.mjs', output: 'out' }, start: { command: 'node serve.mjs', url: 'http://127.0.0.1:5173' } })
  })

  holds(`${at(table)} a Node or Electron module is imported in a build with Vite, webpack or esbuild: orivon-sdk gives each its plugin, orivon() (Next's withOrivon is the row of the Next block)`, async () => {
    for (const bundler of ['./vite', './webpack', './esbuild']) {
      const module = await import(pathToFileURL(orivonSdkFile(bundler)).href) as Record<string, unknown>
      expect(module['orivon'], bundler).toBeTypeOf('function')
    }
  })

  holds(`${rowAt(table, 0)} Nuxt builds with \`nuxt generate\``, () => {
    expect(FRAMEWORKS.find((framework) => framework.id === 'nuxt')?.build?.command).toBe('nuxt generate')
  })

  holds(`${anything} in Nuxt and Astro the line goes in the vite option of nuxt.config.ts and astro.config.mjs: that option takes the plugins of Vite, and orivon() is one`, withShim('aliases', async () => {
    expect(await vitePluginOf()).toMatchObject({ name: 'orivon', enforce: 'pre' })
    expect(FRAMEWORKS.find((framework) => framework.id === 'nuxt')?.detect).toContainEqual({ file: 'nuxt.config.' })
    expect(FRAMEWORKS.find((framework) => framework.id === 'astro')?.detect).toContainEqual({ file: 'astro.config.' })
  }))

  holds(`${rowAt(table, 0)} once the site is installed or holds a grant Orivon refuses the inline import map Nuxt writes by default: the words init prints for Nuxt name the setting and the grant`, () => {
    expect(table.rows[0]?.[1]).toContain('once the site is installed or holds a grant, Orivon refuses the inline import map Nuxt writes by default')
    expect(words.fwNuxtStatic).toContain('set experimental: { entryImportMap: false } in nuxt.config: the default page carries an inline import map, which Orivon refuses once the site holds a grant')
  })

  holds(`${rowAt(table, 2)} ng build writes into dist/, so init sets out to dist-orivon in orivon.json for an Angular project, and the Web3site is built into dist-orivon/`, async () => {
    const dir = writeFolder(ANGULAR_PROJECT)
    const run = await runCli(dir, ['init'])
    expect(run.code, run.text).toBe(0)
    const written = JSON.parse(readFileSync(join(dir, 'orivon.json'), 'utf8')) as { build: { command: string, output: string }, out: string }
    expect(written.build).toEqual({ command: 'ng build', output: 'dist/demo-app/browser' })
    expect(written.out).toBe('dist-orivon')
    expect(table.rows[2]?.[1]).toContain('`ng build` writes into `dist/`, so `init` sets `"out": "dist-orivon"` in `orivon.json`, and the Web3site is in `dist-orivon/`')
  })

  holds(`${rowAt(table, 1)} Astro, and ${rowAt(table, 2)} Angular, are frameworks the SDK knows`, () => {
    expect(FRAMEWORKS.map((framework) => framework.id)).toEqual(expect.arrayContaining(['astro', 'angular']))
  })

  holds(`${rowAt(table, 1)} Astro needs nothing set, run by an AI agent as well: \`start\` passes ASTRO_DEV_BACKGROUND=0 to the command it starts, which keeps Astro's dev server in the foreground where it would start one in the background and end`, async () => {
    const dev = await freePort()
    const files = {
      'orivon.json': JSON.stringify({ framework: 'astro', start: { command: `node dev.mjs ${String(dev)}`, url: `http://127.0.0.1:${String(dev)}` } }),
      'package.json': '{ "name": "acme-shop", "version": "1.0.0" }\n',
      'dev.mjs': "import { writeFileSync } from 'node:fs'\nimport { createServer } from 'node:http'\nwriteFileSync('seen.txt', String(process.env.ASTRO_DEV_BACKGROUND))\ncreateServer((request, response) => { response.setHeader('content-type', 'text/html'); response.end('<!doctype html><title>t</title>') }).listen(Number(process.argv[2]), '127.0.0.1')\n"
    }
    const dir = writeFolder(files)
    const run = await runCli(dir, ['start'], /^Ctrl\+C/, 30_000, { CLAUDECODE: '1' })
    expect(run.lines.some((line) => line.startsWith('Web3site ready')), run.text).toBe(true)
    expect(readFileSync(join(dir, 'seen.txt'), 'utf8')).toBe('0')
  })

  holds(`${rowAt(table, 3)} \`init\` takes a folder of pages as it is: it writes orivon.json with framework html and edits nothing else`, async () => {
    const before = { 'index.html': '<!doctype html><title>a</title>\n', 'about.html': '<!doctype html><title>b</title>\n' }
    const dir = writeFolder(before)
    const run = await runCli(dir, ['init'])
    const after = treeOf(dir)
    expect(run.code).toBe(0)
    expect(JSON.parse(after['orivon.json'] ?? '{}')).toMatchObject({ framework: 'html' })
    expect({ ...after, 'orivon.json': undefined }).toEqual({ ...before, 'orivon.json': undefined })
  })
})
