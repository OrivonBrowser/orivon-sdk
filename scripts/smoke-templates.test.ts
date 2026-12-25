import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkFirst, testNoIntegrations, testSummary } from '../packages/sdk/src/words.ts'
import { bundleHashProblem, cidProblem, expectedCheckProblem, expectedRefusal, folderOf, kindOf, ownTestsRanNothing, smokeTemplate, stepsOf, templateNames, testedNothingProblem } from './smoke-templates.ts'
import { oneBuildProblems, portProblem, shellRow, siteCidProblem } from './smoke-web3site.ts'

describe('smoke templates', () => {
  it('lists the folders that hold a template.json, in order', () => {
    const root = mkdtempSync(join(tmpdir(), 'smoke-names-'))
    try {
      for (const name of ['zeta', 'alpha']) {
        mkdirSync(join(root, name))
        writeFileSync(join(root, name, 'template.json'), '{}')
      }
      mkdirSync(join(root, 'not-a-template'))
      expect(templateNames(root)).toEqual(['alpha', 'zeta'])
      expect(templateNames(join(root, 'missing'))).toEqual([])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('names the folder of a template as its package default ends, so init takes that default, and falls back to project', () => {
    expect(folderOf('name-resolution')).toBe('names')
    expect(folderOf('network-node')).toBe('ethnode')
    expect(folderOf('no-such-template')).toBe('project')
  })

  it('accepts the frozen CID and names the two ways it can be wrong', () => {
    expect(cidProblem('names', 'bafy1', 'bafy1')).toBeUndefined()
    expect(cidProblem('names', 'bafy1', 'bafy2')).toContain('freezes bafy1')
    expect(cidProblem('names', undefined, 'bafy2')).toContain('freeze bafy2')
  })

  it('holds an expected check to exactly the one problem that names the missing file', () => {
    const one = 'problem .well-known/orivon.json: integrations[0].module names "logic/names.wasm", which is not a file in the site folder\n1 integrations · 1 problems, 0 warnings'
    expect(expectedCheckProblem(1, one, 'logic/names.wasm')).toBeUndefined()
    expect(expectedCheckProblem(0, '0 problems', 'logic/names.wasm')).toContain('exit 0')
    expect(expectedCheckProblem(1, `${one}\nproblem a: b`, 'logic/names.wasm')).toContain('gave 2')
    expect(expectedCheckProblem(1, 'problem a: something else', 'logic/names.wasm')).toContain('does not name logic/names.wasm')
    expect(expectedCheckProblem(1, 'no problem line at all', 'logic/names.wasm')).toContain('gave 0')
    expect(expectedCheckProblem(null, '', 'logic/names.wasm')).toContain('no exit code')
  })

  it('accepts the frozen bundle hash of a template that cannot be packed, and names the three ways it can be wrong', () => {
    const hash = `sha256:${'a'.repeat(64)}`
    const printed = `Bundle ${hash} · 3 files · 619 bytes`
    expect(bundleHashProblem('component', hash, printed)).toBeUndefined()
    expect(bundleHashProblem('component', `sha256:${'b'.repeat(64)}`, printed)).toContain(`freezes sha256:${'b'.repeat(64)}`)
    expect(bundleHashProblem('component', undefined, printed)).toContain(`freeze ${hash}`)
    expect(bundleHashProblem('component', hash, 'wrote nothing')).toContain('printed no bundle hash')
  })

  it('holds pack and listing to the one refusal that says to run check, on a project check finds a problem in', () => {
    const line = `problem .well-known/orivon.json: ${checkFirst(1, 'orivon-sdk pack')}`
    expect(expectedRefusal('pack', 1, line)).toBeUndefined()
    expect(expectedRefusal('listing', 1, `problem .well-known/orivon.json: ${checkFirst(1, 'orivon-sdk listing')}`)).toBeUndefined()
    expect(expectedRefusal('pack', 0, 'CID bafy')).toContain('ended with exit 0')
    expect(expectedRefusal('pack', 1, 'problem x: something else')).toContain('something else')
    expect(expectedRefusal('listing', 1, line)).toContain('orivon-sdk listing')
    expect(expectedRefusal('pack', null, '')).toContain('no exit code')
  })

  it('reads the kind a template says it is, and none for a folder that holds no readable template.json', () => {
    expect(kindOf('name-resolution')).toBe('integration')
    expect(kindOf('no-such-template')).toBeUndefined()
  })

  it('holds the test of an integration template to at least one integration tested, since a project with none passes test with exit 0', () => {
    const tested = [`acme-names · NAMES_0_3: 7 vectors passed, 3 skipped`, testSummary(1, 1, 7, 3, 0)].join('\n')
    expect(testedNothingProblem('names', tested)).toBeUndefined()
    expect(testedNothingProblem('names', testSummary(2, 0, 0, 0, 0))).toBeUndefined()
    expect(testedNothingProblem('names', testNoIntegrations)).toContain('tested no integration')
    expect(testedNothingProblem('names', testSummary(0, 0, 0, 0, 0))).toContain('tested no integration')
    expect(testedNothingProblem('names', '')).toContain('names')
  })

  it('holds the own test of a site template to at least one case run, since its test command has nothing to run and a skipped file also ends with exit 0', () => {
    const ran = [' Test Files  1 passed (1)', '      Tests  9 passed (9)', '   Duration  1.1s'].join('\n')
    expect(ownTestsRanNothing('site', ran)).toBeUndefined()
    expect(ownTestsRanNothing('site', '      Tests  1 failed | 8 passed (9)')).toBeUndefined()
    expect(ownTestsRanNothing('site', '      Tests  9 skipped (9)')).toContain('ran no case')
    expect(ownTestsRanNothing('site', '      Tests  2 todo (2)')).toContain('ran no case')
    expect(ownTestsRanNothing('site', '')).toContain('site')
  })

  it('takes a site template through init, check, test, hash and pack, and an integration template through listing too', () => {
    expect(stepsOf('site', 'project')).toEqual([['init', 'project', '--template', 'site'], ['check'], ['test'], ['hash', '--check'], ['pack']])
    expect(stepsOf('name-resolution', 'names')).toEqual([['init', 'names', '--template', 'name-resolution'], ['check'], ['test'], ['hash', '--check'], ['pack'], ['listing']])
  })

  it('fails, and keeps the project, when a step of the path fails', async () => {
    const result = await smokeTemplate('no-such-template')
    try {
      expect(result.problems).toHaveLength(1)
      expect(result.problems[0]).toMatch(/orivon-sdk init project --template no-such-template ended with exit 2/)
      expect(result.cid).toBeUndefined()
      expect(result.kept).toBeDefined()
    } finally {
      if (result.kept !== undefined) rmSync(result.kept, { recursive: true, force: true })
    }
  })
})

describe('the frozen CIDs of a framework template', () => {
  it('takes each site the framework is known to make of the same files, and no other', () => {
    expect(siteCidProblem('web3site-x', ['bafy-a', 'bafy-b'], 'bafy-a', 'here')).toBeUndefined()
    expect(siteCidProblem('web3site-x', ['bafy-a', 'bafy-b'], 'bafy-b', 'here')).toBeUndefined()
    expect(siteCidProblem('web3site-x', ['bafy-a', 'bafy-b'], 'bafy-c', 'here')).toContain('packs to bafy-c and templates/web3site-x/template.json freezes bafy-a, bafy-b')
    expect(siteCidProblem('web3site-x', [], 'bafy-c', 'here')).toContain('holds no smoke.cid: freeze bafy-c here')
  })
})

describe('the desktop shell in the smoke', () => {
  /** A built desktop project: the page Vite wrote in `dist/`, and the site of it in `dist-orivon/`. */
  function built (files: Record<string, string>): string {
    const project = mkdtempSync(join(tmpdir(), 'orivon-sdk-smoke-test-'))
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(project, path, '..'), { recursive: true })
      writeFileSync(join(project, path), text)
    }
    return project
  }
  const PAGE = '<script type="module" crossorigin src="./assets/index-a.js"></script>'
  const HELD = '<script src="orivon-electron/boot.1.js"></script><script type="orivon/held" src="./assets/index-a.js"></script>'
  const GOOD = { 'dist/index.html': PAGE, 'dist/assets/index-a.js': 'page()', 'dist-orivon/index.html': HELD, 'dist-orivon/assets/index-a.js': 'page()', 'dist-orivon/orivon-electron/boot.1.js': 'boot()' }

  it('accepts one build: a page that names its script beside it, the same bytes in the site, and the boot before the page there', () => {
    const project = built(GOOD)
    try {
      expect(oneBuildProblems(project)).toEqual([])
    } finally {
      rmSync(project, { recursive: true, force: true })
    }
  })

  it('names a script the page asks of the root of a server, not one beside the page', () => {
    const project = built({ ...GOOD, 'dist/index.html': PAGE.replace('./assets', '/assets') })
    try {
      expect(oneBuildProblems(project)).toEqual([expect.stringContaining('dist/index.html names its script /assets/index-a.js')])
    } finally {
      rmSync(project, { recursive: true, force: true })
    }
  })

  it('names a file of the page the site holds with other bytes, or does not hold: the site is then another build', () => {
    const other = built({ ...GOOD, 'dist-orivon/assets/index-a.js': 'another()' })
    const missing = built(Object.fromEntries(Object.entries(GOOD).filter(([path]) => path !== 'dist-orivon/assets/index-a.js')))
    try {
      expect(oneBuildProblems(other)).toEqual([expect.stringContaining('assets/index-a.js')])
      expect(oneBuildProblems(missing)).toEqual([expect.stringContaining('assets/index-a.js')])
    } finally {
      rmSync(other, { recursive: true, force: true })
      rmSync(missing, { recursive: true, force: true })
    }
  })

  it('names a site whose page does not load the boot before its own script: the main file would not have run', () => {
    const late = built({ ...GOOD, 'dist-orivon/index.html': '<script type="module" src="./assets/index-a.js"></script><script src="orivon-electron/boot.1.js"></script>' })
    const none = built({ ...GOOD, 'dist-orivon/index.html': PAGE })
    try {
      expect(oneBuildProblems(late)).toEqual([expect.stringContaining('boot')])
      expect(oneBuildProblems(none)).toEqual([expect.stringContaining('boot')])
    } finally {
      rmSync(late, { recursive: true, force: true })
      rmSync(none, { recursive: true, force: true })
    }
  })

  it('names a site that does not declare the port the first example listens on: the permissions were not read from the source', () => {
    const manifest = (capabilities: object): string => JSON.stringify({ orivonApiVersion: 0, capabilities })
    const declared = built({ 'dist-orivon/.well-known/orivon.json': manifest({ net: { tcp: { listen: { local: ['8080'] } } } }) })
    const empty = built({ 'dist-orivon/.well-known/orivon.json': manifest({}) })
    try {
      expect(portProblem(declared)).toBeUndefined()
      expect(portProblem(empty)).toMatch(/declares \{\}, and the first example in the page listens on 8080/)
    } finally {
      rmSync(declared, { recursive: true, force: true })
      rmSync(empty, { recursive: true, force: true })
    }
  })

  it('prints a row of its own for a template whose project took the shell, and none for any other', () => {
    expect(shellRow('web3site-react', { problems: [], cid: 'bafy', desktop: true })).toMatch(/^smoke web3site-react with init --desktop: ok · /)
    expect(shellRow('web3site-next', { problems: [], cid: 'bafy' })).toBeUndefined()
  })
})
