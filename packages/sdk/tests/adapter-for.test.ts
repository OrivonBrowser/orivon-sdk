import { describe, expect, it } from 'vitest'
import { AdapterFailure } from '../src/adapters/failure.ts'
import { adapterFor } from '../src/adapters/index.ts'
import { commandAdapter } from '../src/adapters/command.ts'
import { nextAdapter } from '../src/adapters/next.ts'
import { staticAdapter } from '../src/adapters/static.ts'
import { viteAdapter } from '../src/adapters/vite.ts'
import { problem } from '../src/findings.ts'
import { FRAMEWORKS } from '../src/frameworks.ts'
import { frameworkOf, makingOf, siteOf } from '../src/project.ts'
import { frameworkNames } from '../src/project-settings.ts'
import * as words from '../src/words.ts'
import { projectOf } from './adapter-support.ts'

const PACKAGE = '{ "name": "acme-shop", "version": "1.0.0" }'
const named = (framework: string, more: object = {}) => projectOf({ 'orivon.json': JSON.stringify({ framework, ...more }), 'package.json': PACKAGE })

/** The adapter of each name `framework` takes: the project's own Vite or Next.js, the SDK's own pages, or the commands of the framework's row. */
const BY_NAME: Readonly<Record<string, 'vite' | 'next' | 'static' | 'command'>> = {
  vite: 'vite', react: 'vite', vue: 'vite', svelte: 'vite',
  next: 'next',
  html: 'static', plain: 'static',
  nuxt: 'command', sveltekit: 'command', astro: 'command', 'react-router': 'command', gatsby: 'command', angular: 'command', cra: 'command', parcel: 'command'
}
const ADAPTERS = { vite: viteAdapter, next: nextAdapter, static: staticAdapter, command: commandAdapter }

describe('adapterFor', () => {
  it('has an adapter for every name the framework key takes', () => {
    expect(Object.keys(BY_NAME).sort()).toEqual(frameworkNames().sort())
  })

  it.each(Object.entries(BY_NAME))('gives a project whose framework is %s the %s adapter', async (framework, id) => {
    const project = named(framework)
    expect(await adapterFor(project)).toBe(ADAPTERS[id])
    expect(makingOf(project)?.maker).toBe(id)
    expect(siteOf(project).site).toMatchObject({ name: 'dist', dir: project.outDir, maker: id })
  })

  it('takes the commands of the row for a framework it wraps, with what the row leaves open filled from the folder', () => {
    for (const row of FRAMEWORKS.filter((one) => BY_NAME[one.id] === 'command')) {
      const making = makingOf(named(row.id))
      expect(making?.build?.command, row.id).toBe(row.build?.command.replace('{project}', 'acme-shop').replace('{entry}', 'index.html'))
      expect(making?.build?.output, row.id).toBe(row.build?.output.replace('{project}', 'acme-shop'))
      expect(making?.start?.url, row.id).toBe(row.dev?.url)
      expect(making?.build?.command, row.id).not.toContain('{')
    }
    expect(makingOf(named('nuxt'))).toEqual({ maker: 'command', build: { command: 'nuxt generate', output: '.output/public' }, start: { command: 'nuxt dev', url: 'http://localhost:3000' }, output: '.output/public' })
  })

  it('reads the framework from the folder when the file names none', async () => {
    const vite = projectOf({ 'package.json': '{ "name": "a", "devDependencies": { "vite": "8.0.0" } }' })
    expect(frameworkOf(vite)).toBe('vite')
    expect(await adapterFor(vite)).toBe(viteAdapter)
    const config = projectOf({ 'orivon.json': '{}', 'vite.config.ts': '' })
    expect(await adapterFor(config)).toBe(viteAdapter)
    const next = projectOf({ 'orivon.json': '{}', 'package.json': '{ "name": "a", "dependencies": { "next": "16.0.0" } }' })
    expect(await adapterFor(next)).toBe(nextAdapter)
  })

  it('reads a folder as one of pages only with an orivon.json and a page at its root', async () => {
    const pages = projectOf({ 'orivon.json': '{}', 'index.html': '<!doctype html>' })
    expect(await adapterFor(pages)).toBe(staticAdapter)
    expect(frameworkOf(projectOf({ 'index.html': '<!doctype html>' }))).toBeUndefined()
    expect(frameworkOf(projectOf({ 'orivon.json': '{}', 'public/index.html': '<!doctype html>' }))).toBeUndefined()
  })

  it('gives the project a build command makes the command adapter, whatever its framework', async () => {
    const project = named('react', { build: { command: 'vite build', output: 'dist' }, start: { command: 'vite', url: 'http://localhost:5173' } })
    expect(await adapterFor(project)).toBe(commandAdapter)
    expect(makingOf(project)).toEqual({ maker: 'command', build: { command: 'vite build', output: 'dist' }, start: { command: 'vite', url: 'http://localhost:5173' }, output: 'dist' })
  })

  it('gives a Next.js project its own Next.js, with the folder Next writes a static export to, and a build command of its own in place of it', async () => {
    expect(makingOf(named('next'))).toEqual({ maker: 'next', output: 'out' })
    const written = named('next', { build: { command: 'next build --webpack', output: 'out' } })
    expect(await adapterFor(written)).toBe(commandAdapter)
    expect(makingOf(named('next', { start: { command: 'next dev', url: 'http://localhost:3000' } }))).toEqual({ maker: 'next', start: { command: 'next dev', url: 'http://localhost:3000' }, output: 'out' })
  })

  it('keeps a start the file writes beside a framework that builds', () => {
    expect(makingOf(named('react', { start: { command: 'vite --port 3000', url: 'http://localhost:3000' } }))).toEqual({ maker: 'vite', start: { command: 'vite --port 3000', url: 'http://localhost:3000' }, output: 'dist' })
  })

  it('gives a site that is files already the static adapter', async () => {
    const project = projectOf({ 'orivon.json': '{ "site": "public" }', 'public/index.html': '<!doctype html>' })
    expect(makingOf(project)).toBeUndefined()
    expect(await adapterFor(project)).toBe(staticAdapter)
  })

  it('rejects with what siteOf finds for a project that names nothing to make a site from', async () => {
    const none = projectOf({ 'orivon.json': '{}' })
    await expect(adapterFor(none)).rejects.toBeInstanceOf(AdapterFailure)
    await expect(adapterFor(none)).rejects.toMatchObject({ findings: [problem('orivon.json', words.projectNoSite)] })
    await expect(adapterFor(projectOf({}))).rejects.toMatchObject({ findings: [problem('orivon.json', words.projectNoFile)] })
  })
})
