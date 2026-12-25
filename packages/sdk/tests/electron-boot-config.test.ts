// The SDK's own declaration of the config the Electron boot reads, held equal to the shim's, member for member. The shim's file
// is source, which the shim named by `ORIVON_SHIM_ROOT` has and a published one may not: with none, the spec is skipped by name.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { SHIM } from './own-bundler-support.ts'

const OWN = fileURLToPath(new URL('../src/electron/boot-config.ts', import.meta.url))
const THEIRS = join(SHIM, 'src/shim-electron/boot-contract.ts')

/** Each interface a file declares, by name: its members in order, each as `name: type` with the type written on one line. */
function interfacesOf (file: string): Record<string, string[]> {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const found: Record<string, string[]> = {}
  source.forEachChild((node) => {
    if (!ts.isInterfaceDeclaration(node)) return
    found[node.name.text] = node.members.map((member) => {
      if (!ts.isPropertySignature(member) || member.type === undefined) return member.getText(source)
      return `${member.name.getText(source)}${member.questionToken === undefined ? '' : '?'}: ${member.type.getText(source).replace(/\s+/g, ' ')}`
    })
  })
  return found
}

describe('the boot config', () => {
  it('is declared member for member as the shim declares it, with the index of the files an app packs', (context) => {
    if (!existsSync(THEIRS)) context.skip(`the shim at ${SHIM} has no src/shim-electron/boot-contract.ts: set ORIVON_SHIM_ROOT to a shim that has it`)
    const own = interfacesOf(OWN)
    const theirs = interfacesOf(THEIRS)
    expect(Object.keys(own).sort()).toEqual(['BootConfig', 'BundleRef', 'FilesIndex', 'PackedFile'])
    // The members a plugin's program brings are written for a shim that has them, which an older one does not declare.
    const newer = ['sources?', 'early?']
    const known = (members: string[] = []): string[] => members.filter((member) => !newer.some((name) => member.startsWith(name)) || theirs['BootConfig']?.some((one) => one.startsWith(member.slice(0, member.indexOf(':')))) === true)
    for (const name of Object.keys(own)) expect(known(own[name]), name).toEqual(theirs[name])
  })
})
