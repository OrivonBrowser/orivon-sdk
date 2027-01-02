import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RUNTIME_COPY, SITE_RUNTIME_COPY, TEMPLATES_ROOT, answerProblem, countFiles, fill, isEmptyFolder, listTemplates, projectFiles, readTemplate, templateProblems, writeProject } from '../src/scaffold.ts'
import type { Template, TemplatePrompt } from '../src/scaffold.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { writeFiles } from './bundle-fixtures.ts'

const NAME: TemplatePrompt = { key: 'name', label: 'Display name', default: 'Acme names', pattern: '^[\\p{L}\\p{N}][\\p{L}\\p{N} .-]{0,59}$', hint: 'a short name' }
const NAMESPACE: TemplatePrompt = { key: 'namespace', label: 'Domain', default: '.acme', pattern: '^\\.[a-z0-9-]{1,63}$', hint: 'a dot and a label' }
const PACKAGE: TemplatePrompt = { key: 'package', label: 'Package', default: 'com.acme.names', hint: 'a package name' }
const RESERVED = { domains: ['example', 'test'], countries: ['uk', 'eu'] }

/** A template folder with a manifest-like JSON file, an HTML page and a file that is no text, and a template.json listing what it should. */
function sampleTemplate (extra: Record<string, unknown> = {}): { root: string, dir: string, template: Template } {
  const root = temporary()
  const meta = { name: 'sample', kind: 'integration', description: 'A sample.', prompts: [NAME, NAMESPACE], placeholders: ['a.json', 'index.html'], vendor: ['vendor/runtime.js'], ...extra }
  writeFiles(join(root, 'sample'), {
    'template.json': JSON.stringify(meta),
    'smoke.test.ts': 'not part of a project\n',
    'a.json': '{ "name": "{{name}}", "tld": "{{namespace}}" }\n',
    'index.html': '<title>{{name}}</title>\n',
    'raw.txt': 'keeps {{name}} as it is\n',
    'deep/b.txt': 'b\n'
  })
  const read = readTemplate('sample', root)
  if ('reason' in read) throw new Error(read.reason)
  return { root, dir: join(root, 'sample'), template: read.template }
}

describe('the templates of this repository', () => {
  it('lists name-resolution, and each template has a template.json that reads and a folder with nothing wrong in it', () => {
    const names = listTemplates()
    expect(names).toContain('name-resolution')
    for (const name of names) {
      const read = readTemplate(name)
      expect('template' in read, name).toBe(true)
      if ('template' in read) expect(templateProblems(join(TEMPLATES_ROOT, name), read.template), name).toEqual([])
      if ('template' in read) expect(read.template.kind, name).toBe(name === 'site' ? 'site' : name === 'pear-desktop' ? 'desktop' : name === 'node' || name.startsWith('java-') ? 'plugin' : name.startsWith('linux-') ? 'linux' : 'integration')
    }
  })

  it('writes the page runtime to the one path every template names, and keeps the files that test the template out of a project', () => {
    const read = readTemplate('name-resolution')
    if ('reason' in read) throw new Error(read.reason)
    expect(read.template.vendor).toEqual(['site/vendor/orivon-integration.js'])
    expect(projectFiles(join(TEMPLATES_ROOT, 'name-resolution'))).not.toContain('template.json')
    expect(projectFiles(join(TEMPLATES_ROOT, 'name-resolution'))).not.toContain('smoke.test.ts')
    expect(existsSync(RUNTIME_COPY)).toBe(true)
    expect(existsSync(SITE_RUNTIME_COPY)).toBe(true)
  })

  it('gives each template that has a test a package.json that makes the project modules, outside site/ so the bundle is the same', () => {
    for (const name of listTemplates()) {
      const dir = join(TEMPLATES_ROOT, name)
      const read = readTemplate(name)
      if ('reason' in read) throw new Error(read.reason)
      // A desktop app has no `test/`, and its main process is CommonJS, as Electron apps are.
      // A plugin's project is built and tested where the plugin is.
      if (read.template.kind === 'desktop' || read.template.kind === 'plugin' || read.template.kind === 'linux') continue
      expect(existsSync(join(dir, 'test')), name).toBe(true)
      expect(projectFiles(dir), name).toContain('package.json')
      expect(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')), name).toMatchObject({ private: true, type: 'module' })
      expect(read.template.placeholders, name).not.toContain('package.json')
      expect(read.template.vendor.every((path) => path.startsWith('site/')), name).toBe(true)
      expect(projectFiles(dir).filter((path) => path.startsWith('site/') && path.endsWith('package.json')), name).toEqual([])
    }
  })

  it('holds the licence of its files beside them, in the text of the repository\'s MIT licence', () => {
    expect(readFileSync(join(TEMPLATES_ROOT, 'name-resolution', 'LICENSE'), 'utf8')).toBe(readFileSync(join(TEMPLATES_ROOT, '..', 'LICENSE-MIT'), 'utf8'))
  })
})

describe('listTemplates and readTemplate', () => {
  it('lists the folders that hold a template.json, in order, and nothing for a folder that does not exist', () => {
    const { root } = sampleTemplate()
    mkdirSync(join(root, 'not-a-template'))
    expect(listTemplates(root)).toEqual(['sample'])
    expect(listTemplates(join(root, 'nowhere'))).toEqual([])
  })

  it('reads what the template says, and says what is wrong with one that does not read', () => {
    const { root, template } = sampleTemplate({ smoke: { cid: 'bafy' } })
    expect(readTemplate('sample', root)).toMatchObject({ template: { name: 'sample', placeholders: ['a.json', 'index.html'], smokeCid: 'bafy' } })
    expect(template.prompts.map((prompt) => prompt.key)).toEqual(['name', 'namespace'])
    expect(readTemplate('absent', root)).toEqual({ reason: expect.stringContaining('template.json cannot be read') })
    writeFileSync(join(root, 'sample', 'template.json'), JSON.stringify({ name: 'other', kind: 'integration', description: 'x', prompts: [], placeholders: [], vendor: [] }))
    expect(readTemplate('sample', root)).toEqual({ reason: words.templateShape })
    writeFileSync(join(root, 'sample', 'template.json'), JSON.stringify({ name: 'sample', kind: 'integration', description: 'x', prompts: [{ key: 'a' }], placeholders: [], vendor: [] }))
    expect(readTemplate('sample', root)).toEqual({ reason: words.templatePromptShape })
    writeFileSync(join(root, 'sample', 'template.json'), '{')
    expect(readTemplate('sample', root)).toEqual({ reason: expect.stringContaining('template.json cannot be read') })
  })
})

describe('the kind of a template', () => {
  it('is integration or site, as template.json says, and one that says neither, or nothing, is a template that cannot be used', () => {
    const { root, template } = sampleTemplate()
    expect(template.kind).toBe('integration')
    const meta = { name: 'sample', description: 'x', prompts: [], placeholders: [], vendor: [] }
    writeFileSync(join(root, 'sample', 'template.json'), JSON.stringify({ ...meta, kind: 'site' }))
    expect(readTemplate('sample', root)).toMatchObject({ template: { name: 'sample', kind: 'site' } })
    for (const kind of [undefined, 'Integration', 'app', 3, null]) {
      writeFileSync(join(root, 'sample', 'template.json'), JSON.stringify({ ...meta, kind }))
      expect(readTemplate('sample', root), String(kind)).toEqual({ reason: words.templateShape })
    }
  })
})

describe('answerProblem', () => {
  it('accepts an answer that meets the pattern of its prompt', () => {
    expect(answerProblem(NAME, 'Acme names', RESERVED)).toBeUndefined()
    expect(answerProblem(NAME, 'Café Nöm 2', RESERVED)).toBeUndefined()
    expect(answerProblem(NAMESPACE, '.shop', RESERVED)).toBeUndefined()
  })

  it('refuses an answer that does not, naming the prompt and what it must be', () => {
    expect(answerProblem(NAME, 'a"b', RESERVED)).toBe(words.initAnswer('name', 'a"b', 'a short name'))
    expect(answerProblem(NAME, 'x'.repeat(61), RESERVED)).toBe(words.initAnswer('name', 'x'.repeat(61), 'a short name'))
    expect(answerProblem(NAMESPACE, 'shop', RESERVED)).toBe(words.initAnswer('namespace', 'shop', 'a dot and a label'))
    expect(answerProblem(NAMESPACE, '.Shop', RESERVED)).toMatch(/refused/)
  })

  it('refuses text of more than one line before any pattern is tried', () => {
    expect(answerProblem(PACKAGE, 'a\nb', RESERVED)).toBe(words.initAnswerLine('package'))
    expect(answerProblem(NAME, 'a\u0000b', RESERVED)).toBe(words.initAnswerLine('name'))
  })

  it('holds a package name to the rule of the Store: reverse-DNS, not Orivon\'s own prefix, no first label that is a number', () => {
    expect(answerProblem(PACKAGE, 'com.example.names', RESERVED)).toBeUndefined()
    for (const bad of ['names', 'orivon.names', '1.example.names', 'Com.Example', 'com..names', 'com.example-.names', 'a.b.c.d.e.f.g.h.i']) {
      expect(answerProblem(PACKAGE, bad, RESERVED), bad).toBe(words.initPackageRefused(bad))
    }
  })

  it('refuses a namespace the browser keeps for special use, as it is read from the compatibility table', () => {
    expect(answerProblem(NAMESPACE, '.example', RESERVED)).toBe(words.initNamespaceReserved('.example'))
    expect(answerProblem(NAMESPACE, '.test', RESERVED)).toBe(words.initNamespaceReserved('.test'))
    expect(answerProblem(NAMESPACE, '.test', { domains: [], countries: [] })).toBeUndefined()
  })

  it('refuses a two-letter label ISO 3166-1 holds as a country\'s own, and says what to use instead', () => {
    expect(answerProblem(NAMESPACE, '.uk', RESERVED)).toBe(words.initNamespaceCountry('.uk'))
    expect(answerProblem(NAMESPACE, '.uk', RESERVED)).toContain('a two-letter label ISO 3166-1 holds is a country\'s own; use a label of your own, such as ".acme"')
    expect(answerProblem(NAMESPACE, '.ox', RESERVED)).toBeUndefined()
    expect(answerProblem(NAMESPACE, '.acme', RESERVED)).toBeUndefined()
    expect(answerProblem(NAMESPACE, '.uk', { domains: RESERVED.domains, countries: [] })).toBeUndefined()
  })
})

describe('fill', () => {
  const answers = { name: 'A & B <names> "x"', namespace: '.acme' }

  it('replaces each placeholder and spells the answer as the kind of file spells text', () => {
    expect(fill('a.json', '{ "name": "{{name}}", "tld": "{{namespace}}" }', answers)).toBe('{ "name": "A & B <names> \\"x\\"", "tld": ".acme" }')
    expect(fill('index.html', '<title>{{name}}</title>', answers)).toBe('<title>A &amp; B &lt;names&gt; &quot;x&quot;</title>')
    expect(fill('names.js', "export const OPERATOR = '{{namespace}}'", answers)).toBe("export const OPERATOR = '.acme'")
    expect(fill('README.md', '# {{name}} {{name}}', { name: 'N' })).toBe('# N N')
  })

  it('stops at a placeholder no answer holds, naming the file', () => {
    expect(() => fill('a.json', '{{nobody}}', answers)).toThrow(words.templateUnknownPlaceholder('a.json', 'nobody'))
  })
})

describe('templateProblems', () => {
  it('finds nothing wrong with a template whose placeholders are listed and answered', () => {
    const { dir, template } = sampleTemplate()
    expect(templateProblems(dir, { ...template, placeholders: ['a.json', 'index.html', 'raw.txt'] })).toEqual([])
  })

  it('names a file with placeholders that is not listed, a listed file that is not there, a placeholder no prompt answers and a default its own pattern refuses', () => {
    const { dir, template } = sampleTemplate()
    expect(templateProblems(dir, template)).toEqual([words.templateNotListed('raw.txt')])
    expect(templateProblems(dir, { ...template, placeholders: ['a.json', 'index.html', 'raw.txt', 'gone.txt'] })).toEqual([words.templateListedMissing('gone.txt')])
    writeFileSync(join(dir, 'index.html'), '<title>{{other}}</title>\n')
    expect(templateProblems(dir, { ...template, placeholders: ['a.json', 'index.html', 'raw.txt'] })).toEqual([words.templateUnknownPlaceholder('index.html', 'other')])
    const bad = { ...template, prompts: [{ ...NAME, default: 'a"b' }], placeholders: ['a.json', 'index.html', 'raw.txt'] }
    expect(templateProblems(dir, bad)).toContain(words.templateDefaultRefused('name', 'a"b'))
  })

  it('names a prompt key that cannot be a flag: not letters only, or one of init\'s own flags', () => {
    const { dir, template } = sampleTemplate()
    const listed = ['a.json', 'index.html', 'raw.txt']
    for (const key of ['template', 'yes', 'my-key', 'a_b', 'k1']) {
      expect(templateProblems(dir, { ...template, prompts: [...template.prompts, { ...PACKAGE, key }], placeholders: listed }), key).toContain(words.templatePromptKeyRefused(key))
    }
    expect(templateProblems(dir, { ...template, prompts: [...template.prompts, { ...PACKAGE, key: 'scheme' }], placeholders: listed })).toEqual([])
  })
})

describe('isEmptyFolder', () => {
  it('is true for a folder that is not there yet and one with nothing in it, false for one with a file and for a file', () => {
    const root = temporary()
    expect(isEmptyFolder(join(root, 'new'))).toBe(true)
    expect(isEmptyFolder(root)).toBe(true)
    writeFileSync(join(root, 'a.txt'), 'x')
    expect(isEmptyFolder(root)).toBe(false)
    expect(isEmptyFolder(join(root, 'a.txt'))).toBe(false)
  })

  it('is true for a folder that holds only what a fresh repository leaves, false once anything else is beside it', () => {
    const root = temporary()
    for (const name of words.INIT_FOLDER_KEEPS) {
      mkdirSync(join(root, name), { recursive: true })
      expect(isEmptyFolder(root), name).toBe(true)
    }
    expect(words.INIT_FOLDER_KEEPS).toEqual(['.git', '.gitattributes', '.gitkeep', '.keep'])
    for (const other of ['.gitignore', '.github', 'README.md', '.DS_Store']) {
      writeFileSync(join(root, other), 'x')
      expect(isEmptyFolder(root), other).toBe(false)
      rmSync(join(root, other))
    }
  })

  it('counts none of what a repository keeps in the folder as a file of the project', () => {
    const root = temporary()
    writeFiles(root, { '.git/HEAD': 'x', '.git/objects/ab/cd': 'y', '.gitkeep': '', 'a.txt': 'a', 'site/b.txt': 'b', 'site/.git/note': 'kept: it is not at the top' })
    expect(countFiles(root)).toBe(3)
  })
})

describe('writeProject', () => {
  it('copies the runtime of orivon-site to the vendor path that carries its name, and the page runtime of an integration to any other', () => {
    const { dir, template } = sampleTemplate()
    const target = join(temporary(), 'out')
    const runtime = join(temporary(), 'runtime.js')
    const site = join(temporary(), 'site-runtime.js')
    writeFileSync(runtime, '// the integration runtime\n')
    writeFileSync(site, '// the site runtime\n')
    writeProject(dir, { ...template, placeholders: [], vendor: ['site/vendor/orivon-site.js', 'site/vendor/orivon-integration.js'] }, target, {}, runtime, site)
    expect(readFileSync(join(target, 'site', 'vendor', 'orivon-site.js'), 'utf8')).toBe('// the site runtime\n')
    expect(readFileSync(join(target, 'site', 'vendor', 'orivon-integration.js'), 'utf8')).toBe('// the integration runtime\n')
  })

  it('writes every file but the ones that test the template, fills the listed ones only, and copies the runtime to the vendor path', () => {
    const { dir, template } = sampleTemplate()
    const target = join(temporary(), 'out')
    const runtime = join(temporary(), 'runtime.js')
    writeFileSync(runtime, '// the runtime\n')
    writeProject(dir, { ...template, placeholders: ['a.json', 'index.html'] }, target, { name: 'Acme', namespace: '.acme' }, runtime)
    expect(countFiles(target)).toBe(5)
    expect(readFileSync(join(target, 'a.json'), 'utf8')).toBe('{ "name": "Acme", "tld": ".acme" }\n')
    expect(readFileSync(join(target, 'index.html'), 'utf8')).toBe('<title>Acme</title>\n')
    expect(readFileSync(join(target, 'raw.txt'), 'utf8')).toBe('keeps {{name}} as it is\n')
    expect(readFileSync(join(target, 'deep', 'b.txt'), 'utf8')).toBe('b\n')
    expect(readFileSync(join(target, 'vendor', 'runtime.js'), 'utf8')).toBe('// the runtime\n')
    expect(existsSync(join(target, 'template.json'))).toBe(false)
    expect(existsSync(join(target, 'smoke.test.ts'))).toBe(false)
  })
})
