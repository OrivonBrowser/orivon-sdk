// What a consumer's compiler sees: the examples of the package README, compiled
// alone with the package's own options, must find `window.orivon` and
// `window.orivonIntegration` through the package root and nothing else.
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function options (): ts.CompilerOptions {
  const read = ts.readConfigFile(join(PACKAGE, 'tsconfig.json'), ts.sys.readFile)
  return { ...ts.parseJsonConfigFileContent(read.config, ts.sys, PACKAGE).options, noEmit: true }
}

/** A directory outside the package whose files are modules, as a consumer project's are. */
async function consumerDirectory (): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'orivon-contracts-consumer-'))
  await writeFile(join(dir, 'package.json'), '{"type":"module"}')
  return dir
}

/** The package in `dir`'s node_modules, as a consumer has it: a path to it is none where `dir` is on another drive. */
async function install (dir: string): Promise<void> {
  await mkdir(join(dir, 'node_modules'))
  await symlink(PACKAGE, join(dir, 'node_modules', 'orivon-contracts'), 'junction')
}

function diagnose (files: string[]): string[] {
  const program = ts.createProgram(files, options())
  return ts.getPreEmitDiagnostics(program).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
}

// Each case builds a whole TypeScript program, lib.dom included: slow on a busy machine.
const SLOW = 60_000

describe('the package root as a consumer imports it', () => {
  it('brings the window globals with it: the README examples compile with no other declaration', () => {
    expect(diagnose([join(PACKAGE, 'tests/consumer/site.ts'), join(PACKAGE, 'tests/consumer/integration.ts')])).toEqual([])
  }, SLOW)

  it('does not declare them for a file that never imports the package', async () => {
    const dir = await consumerDirectory()
    try {
      const file = join(dir, 'bare.ts')
      await writeFile(file, 'export const api = window.orivon\nexport const host = window.orivonIntegration\n')
      expect(diagnose([file])).toEqual([
        "Property 'orivon' does not exist on type 'Window & typeof globalThis'.",
        "Property 'orivonIntegration' does not exist on type 'Window & typeof globalThis'."
      ])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }, SLOW)

  it('leaves the global orivon possibly undefined, in each of its spellings, for a program that imports only the package', async () => {
    const dir = await consumerDirectory()
    try {
      const file = join(dir, 'unchecked.ts')
      await install(dir)
      await writeFile(file, `import type { Orivon } from 'orivon-contracts'\nexport type Api = Orivon\nexport const bare = (): unknown => orivon.fetch('a.eth')\nexport const onWindow = (): unknown => window.orivon.fetch('a.eth')\nexport const onGlobal = (): unknown => globalThis.orivon.fetch('a.eth')\n`)
      expect(diagnose([file])).toEqual(["'orivon' is possibly 'undefined'.", "'window.orivon' is possibly 'undefined'.", "'globalThis.orivon' is possibly 'undefined'."])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }, SLOW)

  it('refuses a call that the declared types do not allow', async () => {
    const dir = await consumerDirectory()
    try {
      const file = join(dir, 'wrong.ts')
      await install(dir)
      await writeFile(file, `import type { Manifest } from 'orivon-contracts'\nexport const wrong = (m: Manifest): number => window.orivon!.app.manifest\nexport const unchecked = window.orivonIntegration.version\n`)
      const found = diagnose([file])
      expect(found).toHaveLength(2)
      expect(found[0]).toContain("is not assignable to type 'number'")
      expect(found[1]).toBe("'window.orivonIntegration' is possibly 'undefined'.")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }, SLOW)
})
