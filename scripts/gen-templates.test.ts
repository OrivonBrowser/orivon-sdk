import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkTemplates } from './check-templates.ts'
import { generateTemplates, twinFile, twinFiles, typescriptTemplates } from './gen-templates.ts'
import { REPO_ROOT } from './lib.ts'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

/** A repository root holding the files given, path to text. */
function tree (files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'gen-templates-'))
  roots.push(root)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

const META = JSON.stringify({ name: 'web3site-x', kind: 'web3site', framework: 'x', lang: 'ts', page: 'src/App.tsx', smoke: { cid: 'bafy' } })
const TEMPLATE = {
  'templates/web3site-x/template.json': META,
  'templates/web3site-x/smoke.test.ts': "smokeTemplate('web3site-x')\n",
  'templates/web3site-x/tsconfig.json': '{}\n',
  'templates/web3site-x/package.json': JSON.stringify({ type: 'module', dependencies: { react: '1.0.0' }, devDependencies: { typescript: '5.9.3', '@types/react': '1.0.0', vite: '8.4.2' } }),
  'templates/web3site-x/index.html': '<script type="module" src="/src/main.tsx"></script>\n<script src="./other.ts"></script>\n',
  'templates/web3site-x/src/main.tsx': "import App from './App.tsx'\nconst root = document.getElementById('root')!\n",
  'templates/web3site-x/README.md': '# x\n',
  'templates/web3site-x/.gitignore': 'dist/\n'
}

describe('the JavaScript twin of a framework template', () => {
  it('makes each file the way the twin has it, and leaves out tsconfig.json', () => {
    const files = twinFiles('web3site-x', tree(TEMPLATE))
    expect(Object.keys(files).sort()).toEqual(['.gitignore', 'README.md', 'index.html', 'package.json', 'smoke.test.ts', 'src/main.jsx', 'template.json'])
    expect(JSON.parse(files['template.json'] as string)).toEqual({ name: 'web3site-x-js', kind: 'web3site', framework: 'x', lang: 'js', page: 'src/App.jsx', smoke: { cid: 'bafy' } })
    expect(files['smoke.test.ts']).toBe("smokeTemplate('web3site-x-js')\n")
    expect(JSON.parse(files['package.json'] as string)).toEqual({ type: 'module', dependencies: { react: '1.0.0' }, devDependencies: { vite: '8.4.2' } })
    expect(files['index.html']).toBe('<script type="module" src="/src/main.jsx"></script>\n<script src="./other.js"></script>\n')
    expect(files['src/main.jsx']).toBe("import App from './App.jsx'\nconst root = document.getElementById('root')\n")
    expect(files['README.md']).toBe('# x\n')
  })

  it('takes the types out of the script blocks of a Vue or Svelte component, and leaves out the type checkers of those frameworks', () => {
    const root = tree({
      ...TEMPLATE,
      'templates/web3site-x/package.json': JSON.stringify({ devDependencies: { 'vue-tsc': '3.4.1', 'svelte-check': '4.7.9', vite: '8.4.2' } }),
      'templates/web3site-x/src/App.vue': '<script setup lang="ts">\nconst a: number = 1\n</script>\n\n<template><p>{{ a }}</p></template>\n',
      'templates/web3site-x/src/Clock.svelte': '<script lang="ts">\n  let at: Date = $state(new Date())\n</script>\n\n<p>{at}</p>\n'
    })
    const files = twinFiles('web3site-x', root)
    expect(files['src/App.vue']).toBe('<script setup>\nconst a = 1\n</script>\n\n<template><p>{{ a }}</p></template>\n')
    expect(files['src/Clock.svelte']).toBe('<script>\n  let at = $state(new Date())\n</script>\n\n<p>{at}</p>\n')
    expect(JSON.parse(files['package.json'] as string)).toEqual({ devDependencies: { vite: '8.4.2' } })
  })

  it('freezes for the twin the CID the template names under smoke.jsCid, where the JavaScript project packs to other bytes', () => {
    const meta = JSON.stringify({ name: 'web3site-x', kind: 'web3site', framework: 'x', lang: 'ts', page: 'src/App.vue', smoke: { cid: 'bafy-ts', jsCid: 'bafy-js' } })
    expect(JSON.parse(twinFile('web3site-x', 'template.json', meta)?.text ?? '')).toEqual({ name: 'web3site-x-js', kind: 'web3site', framework: 'x', lang: 'js', page: 'src/App.vue', smoke: { cid: 'bafy-js' } })
  })

  it('gives the twin the other CIDs under smoke.jsOtherCids, never the TypeScript project\'s', () => {
    const smokeOf = (smoke: object): unknown => (JSON.parse(twinFile('web3site-x', 'template.json', JSON.stringify({ kind: 'web3site', lang: 'ts', smoke }))?.text ?? '') as { smoke: unknown }).smoke
    expect(smokeOf({ cid: 'a', otherCids: ['b'], jsCid: 'c', jsOtherCids: ['d'] })).toEqual({ cid: 'c', otherCids: ['d'] })
    expect(smokeOf({ cid: 'a', otherCids: ['b'], jsCid: 'c' })).toEqual({ cid: 'c' })
  })

  it('names the JavaScript file in a script of a package.json the template keeps in a folder of its own, and leaves every other key as it is', () => {
    const shell = JSON.stringify({ main: 'main.cjs', scripts: { desktop: 'electron .', 'desktop:build': 'vite build --config vite.desktop.config.ts' }, devDependencies: { electron: '44.9.3', typescript: '5.9.3' } })
    expect(JSON.parse(twinFile('web3site-x', 'desktop/package.json', shell)?.text ?? '')).toEqual({ main: 'main.cjs', scripts: { desktop: 'electron .', 'desktop:build': 'vite build --config vite.desktop.config.js' }, devDependencies: { electron: '44.9.3', typescript: '5.9.3' } })
    expect(twinFile('web3site-x', 'desktop/vite.desktop.config.ts', "import config from './vite.config.ts'\n\nexport default config\n")).toEqual({ path: 'desktop/vite.desktop.config.js', text: "import config from './vite.config.js'\n\nexport default config\n" })
    expect(twinFile('web3site-x', 'desktop/main.cjs', "require('electron')\n")).toEqual({ path: 'desktop/main.cjs', text: "require('electron')\n" })
  })

  it('is made only for a template whose template.json says kind web3site and lang ts', () => {
    const root = tree({ ...TEMPLATE, 'templates/site/template.json': JSON.stringify({ kind: 'site' }), 'templates/web3site-x-js/template.json': JSON.stringify({ kind: 'web3site', lang: 'js' }), 'templates/broken/template.json': '{' })
    expect(typescriptTemplates(root)).toEqual(['web3site-x'])
    expect(twinFile('web3site-x', 'src/types.d.ts', 'declare const a: string\n')).toEqual({ path: 'src/types.d.ts', text: 'declare const a: string\n' })
  })

  it('is held by check:templates: missing, a file edited, a file left over, and nothing once generated', () => {
    const root = tree(TEMPLATE)
    expect(checkTemplates(root)).toEqual([{ file: 'templates/web3site-x-js', what: 'is missing: run `npm run generate:templates`' }])
    expect(generateTemplates(root)).toEqual(['templates/web3site-x-js'])
    expect(checkTemplates(root)).toEqual([])
    writeFileSync(join(root, 'templates/web3site-x-js/src/main.jsx'), 'edited\n')
    writeFileSync(join(root, 'templates/web3site-x-js/extra.js'), 'x\n')
    expect(checkTemplates(root).map((problem) => problem.file)).toEqual(['templates/web3site-x-js/extra.js', 'templates/web3site-x-js/src/main.jsx'])
    generateTemplates(root)
    expect(checkTemplates(root)).toEqual([])
  })

  it('names the template that holds what has no JavaScript form', () => {
    const root = tree({ ...TEMPLATE, 'templates/web3site-x/src/kind.ts': 'enum Kind { A }\n' })
    expect(checkTemplates(root)).toEqual([{ file: 'templates/web3site-x', what: expect.stringContaining('src/kind.ts:1: an enum has no JavaScript form') }])
  })

  it('is what the generator writes for every template of this repository', () => {
    expect(typescriptTemplates()).toEqual(['web3site-next', 'web3site-react', 'web3site-svelte', 'web3site-vue'])
    expect(checkTemplates(REPO_ROOT)).toEqual([])
  })
})
