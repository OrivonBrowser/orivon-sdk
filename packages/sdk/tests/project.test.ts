// `loadProject` and the commands' way to it: one `orivon.json` at the project root, every key optional, its SDK keys apart from
// its manifest keys, and `package.json` beside it; where the site the commands read is.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { afterEach, describe, expect, it } from 'vitest'
import { problem, warning } from '../src/findings.ts'
import { DEFAULT_SETTINGS, loadProject, projectAt, siteOf } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { MANIFEST_KEYS, SDK_KEYS } from '../src/project-settings.ts'
import * as words from '../src/words.ts'

const MANIFEST_TS = fileURLToPath(new URL('../../contracts/src/manifest.ts', import.meta.url))

/** The members of `interface Manifest` in the contracts, read with the compiler's parser. */
function manifestRootKeys (): string[] {
  const source = ts.createSourceFile(MANIFEST_TS, readFileSync(MANIFEST_TS, 'utf8'), ts.ScriptTarget.Latest)
  const found = source.statements.find((statement): statement is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(statement) && statement.name.text === 'Manifest')
  return (found?.members ?? []).map((member) => (member.name !== undefined && ts.isIdentifier(member.name) ? member.name.text : '')).filter((name) => name !== '')
}

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** A new folder with `files` written into it. */
function folderWith (files: Record<string, string> = {}): string {
  const folder = mkdtempSync(join(tmpdir(), 'orivon-sdk-project-'))
  folders.push(folder)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), text)
  }
  return folder
}

describe('the two key sets', () => {
  it('are apart: no key steers the SDK and is written to the manifest', () => {
    expect(SDK_KEYS.filter((key) => (MANIFEST_KEYS as readonly string[]).includes(key))).toEqual([])
  })

  it('hold every root member of the contracts\' Manifest as a manifest key, but assets, which hash writes', () => {
    const root = manifestRootKeys()
    expect(root).toContain('capabilities')
    expect([...MANIFEST_KEYS, 'assets'].sort()).toEqual([...root].sort())
  })
})

describe('loadProject', () => {
  it('answers a folder with no orivon.json with every default, and no file', () => {
    const folder = folderWith()
    expect(loadProject(folder)).toEqual({
      project: { dir: folder, file: null, settings: DEFAULT_SETTINGS, manifestSource: {}, packageJson: null, stateDir: join(folder, '.orivon'), outDir: join(folder, 'dist') },
      findings: []
    })
  })

  it('sets the SDK keys apart from the manifest keys, takes out $schema, and reads package.json', () => {
    const folder = folderWith({
      'orivon.json': JSON.stringify({ $schema: 'https://example.com/orivon.schema.json', framework: 'react', name: 'Notes', capabilities: { fs: {} }, port: 4790 }),
      'package.json': JSON.stringify({ name: 'notes', version: '1.2.3' })
    })
    const { project, findings } = loadProject(folder)
    expect(findings).toEqual([])
    expect(project).toMatchObject({ file: join(folder, 'orivon.json'), settings: { ...DEFAULT_SETTINGS, framework: 'react', port: 4790 }, manifestSource: { name: 'Notes', capabilities: { fs: {} } }, packageJson: { name: 'notes', version: '1.2.3' } })
  })

  it('names its out folder from out, and from the electron block when out is left out', () => {
    const electron = { main: 'main.js', page: 'index.html' }
    expect(loadProject(folderWith({ 'orivon.json': JSON.stringify({ out: 'public-orivon' }) })).project?.outDir).toMatch(/public-orivon$/)
    expect(loadProject(folderWith({ 'orivon.json': JSON.stringify({ electron }) })).project?.outDir).toMatch(/dist-orivon$/)
  })

  it('refuses assets, which hash writes, and a key in neither set, naming the one it is a slip of', () => {
    const folder = folderWith({ 'orivon.json': JSON.stringify({ assets: ['a.js'], frmework: 'react', colour: 'red', capabilites: {} }) })
    expect(loadProject(folder)).toEqual({
      findings: [
        problem('orivon.json', words.projectAssets),
        problem('orivon.json', words.projectExtraKey('', 'frmework', 'framework')),
        problem('orivon.json', words.projectExtraKey('', 'colour')),
        problem('orivon.json', words.projectExtraKey('', 'capabilites', 'capabilities'))
      ]
    })
  })

  it('says where a syntax error is, and that the file must be an object', () => {
    expect(loadProject(folderWith({ 'orivon.json': '{\n  "port": 4790\n  "out": "x"\n}' })).findings).toEqual([problem('orivon.json', words.projectSyntax(3, 3, words.jsonUnexpected('"')))])
    expect(loadProject(folderWith({ 'orivon.json': '[]' })).findings).toEqual([problem('orivon.json', words.projectNotObject([]))])
    expect(loadProject(folderWith({ 'orivon.json': '' })).findings).toEqual([problem('orivon.json', words.projectSyntax(1, 1, words.jsonEnd))])
  })

  it('reads a package.json that does not read as none, with a warning, and keeps the project', () => {
    const { project, findings } = loadProject(folderWith({ 'package.json': '{ "name": ' }))
    expect(project?.packageJson).toBeNull()
    expect(findings).toEqual([warning('package.json', expect.stringMatching(/^cannot be read, so the manifest's id, name and version come from orivon\.json or the folder's name: /) as string)])
  })

  it('never throws, whatever the folder holds', () => {
    const folder = folderWith()
    mkdirSync(join(folder, 'orivon.json'))
    expect(loadProject(folder).findings).toEqual([problem('orivon.json', expect.stringMatching(/^cannot be read: /) as string)])
  })
})

describe('projectAt', () => {
  it('reads orivon.json of the working folder, of a folder --config names, or the file --config names, and names it that way in a finding', () => {
    const folder = folderWith({ 'orivon.json': '{ "site": "web" }' })
    expect(projectAt(folder)).toMatchObject({ project: { dir: folder, settings: { site: 'web' } }, shown: 'orivon.json' })
    expect(projectAt(dirname(folder), basename(folder))).toMatchObject({ project: { dir: folder }, shown: join(basename(folder), 'orivon.json') })
    expect(projectAt(dirname(folder), `${basename(folder)}/`)).toMatchObject({ project: { dir: folder } })
    expect(projectAt(tmpdir(), join(folder, 'orivon.json'))).toMatchObject({ project: { dir: folder }, shown: join(folder, 'orivon.json') })
    writeFileSync(join(folder, 'orivon.json'), '[]')
    expect(projectAt(dirname(folder), basename(folder)).findings).toEqual([problem(join(basename(folder), 'orivon.json'), words.projectNotObject([]))])
  })

  it('takes a folder with no orivon.json as a project at its defaults, and says a file it names that is not there, or is not orivon.json, is not one', () => {
    const folder = folderWith({ 'other.json': '{}' })
    expect(projectAt(dirname(folder), basename(folder)).project?.file).toBeNull()
    expect(projectAt(folder, 'orivon.json').findings).toEqual([problem('orivon.json', words.projectMissing)])
    expect(projectAt(folder, 'other.json').findings).toEqual([problem('other.json', words.projectPathNamed)])
    expect(projectAt(folder, 'nowhere/orivon.json').findings).toEqual([problem('nowhere/orivon.json', words.projectMissing)])
  })
})

describe('siteOf', () => {
  const project = (files: Record<string, string>): Project => loadProject(folderWith(files)).project as Project

  it('is the out folder for a project with a build', () => {
    const built = project({ 'orivon.json': JSON.stringify({ build: { command: 'vite build', output: 'dist' } }) })
    expect(siteOf(built)).toEqual({ site: { name: 'dist', dir: built.outDir, build: { command: 'vite build', output: 'dist' }, maker: 'command' }, findings: [] })
  })

  it('is the folder site names for a site that is files already', () => {
    const plain = project({ 'orivon.json': JSON.stringify({ site: 'web/public' }) })
    expect(siteOf(plain)).toEqual({ site: { name: 'web/public', dir: join(plain.dir, 'web/public') }, findings: [] })
  })

  it('is the out folder for a project its framework builds, named by the file or shown by the folder', () => {
    const react = project({ 'orivon.json': '{ "framework": "react" }' })
    expect(siteOf(react)).toEqual({ site: { name: 'dist', dir: react.outDir, maker: 'vite' }, findings: [] })
    const next = project({ 'package.json': '{ "name": "a", "dependencies": { "next": "16.0.0" } }' })
    expect(siteOf(next)).toEqual({ site: { name: 'dist', dir: next.outDir, maker: 'next' }, findings: [] })
    const nuxt = project({ 'package.json': '{ "name": "a", "dependencies": { "nuxt": "4.0.0" } }' })
    expect(siteOf(nuxt).site).toMatchObject({ name: 'dist', maker: 'command', build: { command: 'nuxt generate' } })
  })

  it('is a problem when orivon.json is missing, or names nothing to make a site from, or writes manifest keys beside site, whose manifest is in its folder', () => {
    expect(siteOf(project({})).findings).toEqual([problem('orivon.json', words.projectNoFile)])
    expect(siteOf(project({ 'orivon.json': '{ "port": 4790 }' })).findings).toEqual([problem('orivon.json', words.projectNoSite)])
    expect(siteOf(project({ 'orivon.json': '{ "site": "site", "name": "A", "capabilities": {} }' })).findings).toEqual([problem('orivon.json', words.projectManifestWithSite(['name', 'capabilities'], 'site'))])
  })
})
