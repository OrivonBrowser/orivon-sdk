// docs/build/frameworks.mdx held to the SDK: each setting row is present in the template `init` writes for its framework, each
// block of code is what that template holds and compiles, and each row of "Other frameworks" is a row the SDK knows.
import { mkdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { FRAMEWORKS } from '../src/frameworks.ts'
import * as words from '../src/words.ts'
import { compilerIssues, orivonSdkFile, withShim } from './docs-pages-checks.ts'
import { at, detected, holds, pageOf, plainSite, rowAt, runCli, templateText, treeOf, writeFolder } from './docs-pages-support.ts'

vi.setConfig({ testTimeout: 60_000 })

const page = await pageOf('frameworks')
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
    symlinkSync(join(REPO_ROOT, 'node_modules/vite'), join(dir, 'node_modules/vite'), 'dir')
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    const shipped = Object.keys(treeOf(join(dir, 'dist')))
    expect(shipped.filter((path) => path.endsWith('.css'))).toHaveLength(1)
    expect(shipped.filter((path) => path.endsWith('.png'))).toEqual([])
  }))

  holds(`${at(rule4)} \`build\` ships no pre-compressed file: one beside its plain file is left out with one warning that counts them, and one with none is named`, async () => {
    const dir = writeFolder({
      ...plainSite('document.title = "notes"\n'),
      'main.js.gz': 'compressed',
      'main.js.br': 'compressed',
      'data/notes.json.br': 'compressed'
    })
    const run = await runCli(dir, ['build'])
    expect(run.code, run.text).toBe(0)
    expect(Object.keys(treeOf(join(dir, 'dist'))).filter((path) => /\.(?:gz|br)$/.test(path))).toEqual([])
    expect(run.lines).toContain(`warning .orivon/raw: ${words.buildPrecompressedTwins(2)}`)
    expect(run.lines).toContain(`warning .orivon/raw/data/notes.json.br: ${words.buildPrecompressedAlone('notes.json')}`)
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

  holds(`${at(router)} the block is TypeScript the compiler parses`, async () => {
    expect(await compilerIssues(writeFolder({}), 'src/router.ts', router.body)).toEqual([])
  })
})

describe('Svelte', () => {
  const heading = page.headings.find((candidate) => candidate.text === 'Svelte')

  holds(`${heading === undefined ? 'frameworks.mdx' : at(heading)} \`init\` writes a Svelte project on Vite, and the template opens in onMount and returns the cleanup from it`, () => {
    expect(JSON.parse(templateText('svelte', 'package.json'))).toMatchObject({ devDependencies: { vite: expect.any(String) } })
    const text = templateText('svelte', 'src/App.svelte')
    expect(text).toContain('onMount(')
    expect(text).toMatch(/onMount\([\s\S]*\breturn\b/)
  })
})

describe('Other frameworks', () => {
  const table = rowsUnder('Other frameworks')

  holds(`${at(table)} a Node or Electron module is imported in a build with Vite, webpack or esbuild: orivon-sdk gives each its plugin, orivon() (Next's withOrivon is the row of the Next block)`, async () => {
    for (const bundler of ['./vite', './webpack', './esbuild']) {
      const module = await import(pathToFileURL(orivonSdkFile(bundler)).href) as Record<string, unknown>
      expect(module['orivon'], bundler).toBeTypeOf('function')
    }
  })

  holds(`${rowAt(table, 0)} Nuxt builds with \`nuxt generate\``, () => {
    expect(FRAMEWORKS.find((framework) => framework.id === 'nuxt')?.build?.command).toBe('nuxt generate')
  })

  holds(`${rowAt(table, 1)} Astro, and ${rowAt(table, 2)} Angular, are frameworks the SDK knows`, () => {
    expect(FRAMEWORKS.map((framework) => framework.id)).toEqual(expect.arrayContaining(['astro', 'angular']))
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
