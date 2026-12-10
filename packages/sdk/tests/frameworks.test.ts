// The table of frameworks `init` knows, and the detection that picks a row: one committed tree per row (a package.json and
// the config file names, nothing installed), two trees that look like another row, and a tree that is no row at all.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readPackage } from '../src/commands/init-site.ts'
import { listProject } from '../src/project-files.ts'
import { detect, detectedBy } from '../src/framework-detect.ts'
import { FRAMEWORKS } from '../src/frameworks.ts'
import * as words from '../src/words.ts'

const TREES = fileURLToPath(new URL('./fixtures/frameworks/', import.meta.url))

function treeOf (name: string): { files: string[], pkg: Record<string, unknown> } {
  const root = join(TREES, name)
  const pkg = readPackage(root)
  if ('reason' in pkg) throw new Error(pkg.reason)
  return { files: listProject(root), pkg: pkg.pkg }
}

const found = (name: string): string => {
  const { files, pkg } = treeOf(name)
  const row = detect(files, pkg)
  return row === 'unknown' ? row : row.id
}

describe('the table', () => {
  it('holds a row for each of the eleven frameworks, one id each', () => {
    expect(FRAMEWORKS.map((row) => row.id)).toEqual(['next', 'nuxt', 'sveltekit', 'astro', 'react-router', 'gatsby', 'angular', 'cra', 'parcel', 'vite', 'plain'])
    expect(new Set(FRAMEWORKS.map((row) => row.id)).size).toBe(FRAMEWORKS.length)
  })

  it.each(FRAMEWORKS.map((row) => [row.id, row] as const))('has a detection tree for %s that detects it, and sentences that say something', (id, row) => {
    expect(existsSync(join(TREES, id, 'package.json')), `a tree named ${id}`).toBe(true)
    expect(found(id)).toBe(id)
    expect(row.name.trim()).not.toBe('')
    expect(row.underPath.trim()).not.toBe('')
    expect(row.staticSite?.trim() ?? 'none').not.toBe('')
    expect(row.repeatable?.trim() ?? 'none').not.toBe('')
    expect(row.routing.trim()).not.toBe('')
    expect(row.detect.length).toBeGreaterThan(0)
    expect(typeof row.confirmed).toBe('boolean')
  })

  it('gives every row that builds a command and a folder, and every row that serves a loopback address with a port', () => {
    for (const row of FRAMEWORKS) {
      if (row.build !== undefined) expect([row.id, row.build.command.trim() !== '', row.build.output.trim() !== '']).toEqual([row.id, true, true])
      else expect(row.site, `${row.id} builds nothing, so it names where its site may be`).toBeDefined()
      if (row.dev !== undefined) expect(new URL(row.dev.url).port, row.id).toMatch(/^\d{4,5}$/)
    }
  })

  it('keeps its sentences in words.ts: a row holds the ones words/init.ts names', () => {
    const row = FRAMEWORKS.find((one) => one.id === 'vite')
    expect(row?.staticSite).toBeUndefined()
    expect(row?.underPath).toBe(words.fwVitePath)
    expect(row?.routing).toBe(words.fwViteRouting)
  })
})

describe('detect', () => {
  it('takes the more specific framework when a project holds two: Next before React, SvelteKit before Vite, Nuxt before Vue, React Router before Vite', () => {
    expect(found('next')).toBe('next')
    expect(found('sveltekit')).toBe('sveltekit')
    expect(found('nuxt')).toBe('nuxt')
    expect(found('react-router')).toBe('react-router')
    expect(treeOf('sveltekit').files).toContain('vite.config.ts')
    expect(treeOf('react-router').files).toContain('vite.config.ts')
  })

  it('does not take a Svelte project that is no SvelteKit one for SvelteKit, though it has a svelte.config.js', () => {
    expect(treeOf('lookalike-svelte').files).toContain('svelte.config.js')
    expect(found('lookalike-svelte')).toBe('vite')
  })

  it('does not take a site with a build script for plain HTML, though it holds an index.html', () => {
    expect(treeOf('lookalike-build-script').files).toContain('public/index.html')
    expect(found('lookalike-build-script')).toBe('unknown')
  })

  it('finds plain HTML in a folder, and at the root, and nothing in a project that holds no site', () => {
    expect(found('plain')).toBe('plain')
    expect(found('plain-at-root')).toBe('plain')
    expect(found('nothing')).toBe('unknown')
  })

  it('answers from the listing and the package alone, a dependency anywhere in the usual lists and a config file by its name with any extension', () => {
    const vite = FRAMEWORKS.find((row) => row.id === 'vite')
    expect(detect([], { dependencies: { vite: '1' } })).toBe(vite)
    expect(detect([], { devDependencies: { vite: '1' } })).toBe(vite)
    expect(detect(['vite.config.mjs'], {})).toBe(vite)
    expect(detect(['src/vite.config.mjs'], {})).toBe('unknown')
    expect(detect(['vite.configuration'], {})).toBe('unknown')
    expect(detect([], { dependencies: 'vite' })).toBe('unknown')
  })

  it('says what it found: the dependency first, then the file', () => {
    const vite = FRAMEWORKS.find((row) => row.id === 'vite')
    if (vite === undefined) throw new Error('no vite row')
    expect(detectedBy(vite, ['vite.config.ts'], { devDependencies: { vite: '1' } })).toBe(words.initByDependency('vite'))
    expect(detectedBy(vite, ['vite.config.ts'], {})).toBe(words.initByFile('vite.config.ts'))
    expect(words.initByDependency('vite')).toBe('dependency "vite"')
    expect(words.initByFile('vite.config.ts')).toBe('file vite.config.ts')
  })
})
