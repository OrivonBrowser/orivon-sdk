// docs/build/frameworks.mdx held to the SDK: each setting row is present in the template `init` writes for its framework, each
// block of code is what that template holds and compiles, and each row of "Other frameworks" is a row the SDK knows.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { ADAPTER_ROWS } from '../src/adapters/index.ts'
import { FRAMEWORKS } from '../src/frameworks.ts'
import { compilerIssues } from './docs-pages-checks.ts'
import { at, detected, fails, holds, pageOf, plainSite, rowAt, runCli, templateText, treeOf, writeFolder } from './docs-pages-support.ts'

vi.setConfig({ testTimeout: 60_000 })

const page = await pageOf('frameworks')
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

describe('React', () => {
  const table = rowsUnder('React')
  const main = block('src/main.tsx')

  fails(`${rowAt(table, 0)} \`init\` writes a Vite project, and the template routes with createHashRouter, never createBrowserRouter`, () => {
    expect(JSON.parse(templateText('react', 'package.json'))).toMatchObject({ devDependencies: { vite: expect.any(String) } })
    const router = templateText('react', 'src/main.tsx')
    expect(router).toContain('createHashRouter')
    expect(router).not.toContain('createBrowserRouter')
  })

  fails(`${rowAt(table, 1)} every effect of the template that opens something has a cleanup`, () => {
    const files = treeOf(join(REPO_ROOT, 'templates/web3site-react'))
    expect(Object.keys(files).filter((path) => /\.tsx$/.test(path)).flatMap((path) => effectsWithoutCleanup(files[path] as string).map((effect) => `${path}: ${effect}`))).toEqual([])
    expect(files['src/App.tsx']).toContain('useEffect(')
  })

  fails(`${rowAt(table, 1)} the template runs in Strict Mode, which mounts each component twice while you develop`, () => {
    expect(templateText('react', 'src/main.tsx')).toMatch(/<StrictMode>|<React\.StrictMode>/)
  })

  fails(`${at(main)} the template's src/main.tsx holds the block's import, its router and its provider`, () => {
    holdsLines(templateText('react', 'src/main.tsx'), [lines(main.body)[0] as string, 'const router = createHashRouter([', '<RouterProvider router={router} />'])
  })

  holds(`${at(main)} the block is TypeScript the compiler parses`, async () => {
    expect(await compilerIssues(writeFolder({}), 'src/main.tsx', main.body)).toEqual([])
  })

  const server = block('src/server.ts')
  holds(`${at(server)} the module-level server is TypeScript the compiler parses`, async () => {
    expect(await compilerIssues(writeFolder({}), 'src/server.ts', server.body)).toEqual([])
  })
  fails(`${at(server)} detection reads the module-level server as net.tcp.listen on local 8080`, async () => {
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
      fails(`${rowAt(table, index)} the template's next.config.ts has \`${row[0]?.replace(/`/g, '') ?? ''}\``, () => {
        expect(templateText('next', 'next.config.ts')).toContain(SETTINGS[index] as string)
      })
    } else {
      fails(`${rowAt(table, index)} a file of the template that imports a Node or Electron module begins with 'use client'`, () => {
        const files = treeOf(join(REPO_ROOT, 'templates/web3site-next'))
        const importing = Object.entries(files).filter(([path, text]) => /^app\//.test(path) && /from '(?:node:|electron)/.test(text))
        expect(importing.length).toBeGreaterThan(0)
        expect(importing.filter(([, text]) => !/^\s*'use client'/.test(text)).map(([path]) => path)).toEqual([])
      })
    }
  }

  fails(`${at(config)} the template's next.config.ts holds every line of the block`, () => {
    holdsLines(templateText('next', 'next.config.ts'), lines(config.body))
  })

  holds(`${at(config)} the block is TypeScript the compiler parses`, async () => {
    expect(await compilerIssues(writeFolder({}), 'next.config.ts', config.body)).toEqual([])
  })

  fails(`${at(config)} orivon-sdk exports withOrivon from orivon-sdk/next`, () => {
    const manifest = JSON.parse(readFileSync(join(REPO_ROOT, 'packages/orivon-sdk/package.json'), 'utf8')) as { exports?: Record<string, unknown> }
    expect(manifest.exports).toHaveProperty(['./next'])
    expect(readFileSync(join(REPO_ROOT, 'packages/orivon-sdk/src/next.ts'), 'utf8')).toMatch(/export (?:function|const) withOrivon\b/)
  })
})

describe('Vue', () => {
  const table = rowsUnder('Vue')
  const router = block('src/router.ts')

  fails(`${rowAt(table, 0)} \`init\` writes a Vite project whose router uses createWebHashHistory(), never createWebHistory()`, () => {
    expect(JSON.parse(templateText('vue', 'package.json'))).toMatchObject({ devDependencies: { vite: expect.any(String) } })
    const text = templateText('vue', 'src/router.ts')
    expect(text).toContain('createWebHashHistory()')
    expect(text).not.toMatch(/createWebHistory\(/)
  })

  fails(`${rowAt(table, 1)} the template opens in onMounted and closes in onUnmounted`, () => {
    const text = templateText('vue', 'src/App.vue')
    expect(text).toContain('onMounted(')
    expect(text).toContain('onUnmounted(')
  })

  fails(`${rowAt(table, 2)} the template holds a server or socket in a plain variable or shallowRef, never ref or reactive`, () => {
    const text = templateText('vue', 'src/App.vue')
    expect(text).toMatch(/\b(?:server|socket)\b/i)
    expect(text).not.toMatch(/\b(?:server|socket)\w*\s*=\s*(?:ref|reactive)\(/i)
  })

  fails(`${at(router)} the template's src/router.ts holds the block's import, its router and its history`, () => {
    holdsLines(templateText('vue', 'src/router.ts'), [lines(router.body)[0] as string, 'export const router = createRouter({', 'history: createWebHashHistory(),'])
  })

  holds(`${at(router)} the block is TypeScript the compiler parses`, async () => {
    expect(await compilerIssues(writeFolder({}), 'src/router.ts', router.body)).toEqual([])
  })
})

describe('Svelte', () => {
  const heading = page.headings.find((candidate) => candidate.text === 'Svelte')

  fails(`${heading === undefined ? 'frameworks.mdx' : at(heading)} \`init\` writes a Svelte project on Vite, and the template opens in onMount and returns the cleanup from it`, () => {
    expect(JSON.parse(templateText('svelte', 'package.json'))).toMatchObject({ devDependencies: { vite: expect.any(String) } })
    const text = templateText('svelte', 'src/App.svelte')
    expect(text).toContain('onMount(')
    expect(text).toMatch(/onMount\([\s\S]*\breturn\b/)
  })
})

describe('Other frameworks', () => {
  const table = rowsUnder('Other frameworks')

  holds(`${at(table)} a Node or Electron module is imported in a build with Vite, Next, webpack or esbuild: the SDK has an adapter for each`, () => {
    expect(Object.keys(ADAPTER_ROWS)).toEqual(expect.arrayContaining(['vite', 'next', 'webpack', 'esbuild']))
  })

  holds(`${rowAt(table, 0)} Nuxt builds with \`nuxt generate\``, () => {
    expect(FRAMEWORKS.find((framework) => framework.id === 'nuxt')?.build?.command).toBe('nuxt generate')
  })

  holds(`${rowAt(table, 1)} Astro, and ${rowAt(table, 2)} Angular, are frameworks the SDK knows`, () => {
    expect(FRAMEWORKS.map((framework) => framework.id)).toEqual(expect.arrayContaining(['astro', 'angular']))
  })

  fails(`${rowAt(table, 3)} \`init\` takes a folder of pages as it is: it writes orivon.json with framework html and edits nothing else`, async () => {
    const before = { 'index.html': '<!doctype html><title>a</title>\n', 'about.html': '<!doctype html><title>b</title>\n' }
    const dir = writeFolder(before)
    const run = await runCli(dir, ['init'])
    const after = treeOf(dir)
    expect(run.code).toBe(0)
    expect(JSON.parse(after['orivon.json'] ?? '{}')).toMatchObject({ framework: 'html' })
    expect({ ...after, 'orivon.json': undefined }).toEqual({ ...before, 'orivon.json': undefined })
  })
})
