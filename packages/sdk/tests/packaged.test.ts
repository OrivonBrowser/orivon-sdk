// The two places the command line finds files that are not its own code, from source and from an installed package.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { RUNTIME_COPY, SITE_RUNTIME_COPY, TEMPLATES_ROOT, countFiles, firstFolder, listTemplates, projectFiles, projectPath, readTemplate, writeProject } from '../src/scaffold.ts'

const made: string[] = []
const temp = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'orivon-sdk-packaged-'))
  made.push(dir)
  return dir
}
afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }) })

describe('firstFolder', () => {
  it('takes the first folder that exists, so a package finds its templates beside dist/ and a checkout finds them at its root', () => {
    const root = temp()
    mkdirSync(join(root, 'second'))
    expect(firstFolder([join(root, 'first'), join(root, 'second')])).toBe(join(root, 'second'))
    mkdirSync(join(root, 'first'))
    expect(firstFolder([join(root, 'first'), join(root, 'second')])).toBe(join(root, 'first'))
  })

  it('names the last candidate when none exists', () => {
    expect(firstFolder(['/nowhere/a', '/nowhere/b'])).toBe('/nowhere/b')
  })
})

describe('from source', () => {
  it('finds the repository templates and the page runtimes of the @orivon/integration and @orivon/site packages', () => {
    expect(existsSync(TEMPLATES_ROOT)).toBe(true)
    expect(listTemplates()).toContain('name-resolution')
    expect(fileURLToPath(RUNTIME_COPY).replace(/\\/g, '/')).toMatch(/\/packages\/integration\/src\/index\.js$/)
    expect(readFileSync(RUNTIME_COPY, 'utf8')).toContain('defineIntegration')
    expect(fileURLToPath(SITE_RUNTIME_COPY).replace(/\\/g, '/')).toMatch(/\/packages\/site\/src\/index\.js$/)
    expect(readFileSync(SITE_RUNTIME_COPY, 'utf8')).toContain('export async function siteState')
  })
})

describe('a template stored for npm', () => {
  it('maps _gitignore to .gitignore and leaves every other name alone', () => {
    expect(projectPath('_gitignore')).toBe('.gitignore')
    expect(projectPath('site/_gitignore')).toBe('site/.gitignore')
    expect(projectPath('site/index.html')).toBe('site/index.html')
    expect(projectPath('a_gitignore')).toBe('a_gitignore')
  })

  it('is written as a project that holds .gitignore', () => {
    const root = temp()
    const templateDir = join(root, 'template')
    mkdirSync(templateDir)
    writeFileSync(join(templateDir, '_gitignore'), 'out/\n')
    writeFileSync(join(templateDir, 'a.txt'), 'a\n')
    const template = { name: 't', kind: 'integration' as const, description: 'd', prompts: [], placeholders: [], vendor: [] }
    expect(projectFiles(templateDir)).toEqual(['_gitignore', 'a.txt'])
    const runtime = join(root, 'runtime.js')
    writeFileSync(runtime, '// runtime\n')
    const target = join(root, 'project')
    writeProject(templateDir, template, target, {}, runtime)
    expect(countFiles(target)).toBe(2)
    expect(readFileSync(join(target, '.gitignore'), 'utf8')).toBe('out/\n')
    expect(existsSync(join(target, '_gitignore'))).toBe(false)
  })

  it('is the folder the repository holds under its real name', () => {
    const read = readTemplate('name-resolution')
    expect('template' in read).toBe(true)
    expect(projectFiles(join(TEMPLATES_ROOT, 'name-resolution'))).toContain('.gitignore')
  })
})
