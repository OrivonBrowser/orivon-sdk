// The standards package's sources are checked with no Node types, so a Node global in them is a type error; its tests,
// which run under Node, have a config of their own. Both are read with the compiler, as `tsc -p` reads them.
import { join, sep } from 'node:path'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './lib.ts'

const PACKAGE = join(REPO_ROOT, 'packages', 'standards')
// 2304, 2580 and 2591 are the compiler's three ways of saying it cannot find a name, the last when the name is a Node global.
const NOT_FOUND = [2304, 2580, 2591]

function parse (name: string): ts.ParsedCommandLine {
  const path = join(PACKAGE, name)
  const read = ts.readConfigFile(path, ts.sys.readFile)
  if (read.error !== undefined) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, '\n'))
  return ts.parseJsonConfigFileContent(read.config, ts.sys, PACKAGE, undefined, path)
}

/** The diagnostic codes of `source` compiled as a file of the package, under the options of the config `name`. */
function codesFor (name: string, source: string): number[] {
  const options = { ...parse(name).options, noEmit: true }
  // With `/` between folders, as the compiler names every file, on Windows too.
  const probe = join(PACKAGE, 'src', 'probe-under-test.ts').split(sep).join('/')
  const host = ts.createCompilerHost(options)
  const { fileExists, readFile, getSourceFile } = host
  host.fileExists = (path) => path === probe || fileExists(path)
  host.readFile = (path) => (path === probe ? source : readFile(path))
  host.getSourceFile = (path, languageVersion, ...rest) => (path === probe ? ts.createSourceFile(path, source, languageVersion) : getSourceFile(path, languageVersion, ...rest))
  return ts.getPreEmitDiagnostics(ts.createProgram([probe], options, host)).map((diagnostic) => diagnostic.code)
}

const PROBE = 'export const here = process.cwd()\n'

describe('the standards package configs', () => {
  it('check src and generated with no Node types: a Node global in a source is an error', () => {
    expect(parse('tsconfig.json').options.types).toEqual([])
    expect(codesFor('tsconfig.json', PROBE).some((code) => NOT_FOUND.includes(code))).toBe(true)
  })

  it('check the tests with the Node types, where the same global is fine', () => {
    expect(codesFor('tsconfig.tests.json', PROBE).filter((code) => NOT_FOUND.includes(code))).toEqual([])
  })

  it('split the files: tests only in the second', () => {
    const relative = (name: string): string[] => parse(name).fileNames.map((file) => file.slice(PACKAGE.length + 1))
    expect(relative('tsconfig.json').some((file) => file.startsWith('tests/'))).toBe(false)
    expect(relative('tsconfig.json')).toEqual(expect.arrayContaining(['index.ts', 'generated/codes.ts']))
    const tests = relative('tsconfig.tests.json')
    expect(tests.length).toBeGreaterThan(0)
    expect(tests.every((file) => file.startsWith('tests/'))).toBe(true)
  })

  it('are both run by the root typecheck script', async () => {
    const { scripts } = JSON.parse(await readFile(join(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    const steps = (scripts['typecheck'] ?? '').split(' && ')
    expect(steps).toContain('tsc --noEmit -p packages/standards/tsconfig.json')
    expect(steps).toContain('tsc --noEmit -p packages/standards/tsconfig.tests.json')
  })
})

describe('erasableSyntaxOnly', () => {
  const CONFIGS = ['tsconfig.json', 'tsconfig.build.json', 'packages/contracts/tsconfig.json', 'packages/standards/tsconfig.json', 'packages/standards/tsconfig.tests.json', 'packages/integration/tsconfig.json', 'packages/sdk/tsconfig.json']

  it('is on in every config: Node runs each file by stripping its types, so a copy that needs a transform fails the typecheck', () => {
    for (const config of CONFIGS) {
      const path = join(REPO_ROOT, config)
      const read = ts.readConfigFile(path, ts.sys.readFile)
      expect(read.error, config).toBeUndefined()
      const options = ts.parseJsonConfigFileContent(read.config, ts.sys, join(path, '..'), undefined, path).options
      expect(options.erasableSyntaxOnly, config).toBe(true)
    }
  })
})
