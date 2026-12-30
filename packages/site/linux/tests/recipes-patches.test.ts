import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const patches = fileURLToPath(new URL('../libs/patches', import.meta.url))

/** The files a patch creates. */
const created = (patch: string): string[] => [...patch.matchAll(/^\+\+\+ b\/(\S+)[^\n]*\n@@ -0,0 /gm)].map((match) => match[1] ?? '')

describe('the patches of a recipe', () => {
  it('never create one file twice, so they apply to the released source', () => {
    const twice: string[] = []
    for (const folder of readdirSync(patches, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
      const seen = new Set<string>()
      for (const name of readdirSync(join(patches, folder.name)).filter((file) => file.endsWith('.patch')).sort()) {
        for (const file of created(readFileSync(join(patches, folder.name, name), 'utf8'))) {
          if (seen.has(file)) twice.push(`${folder.name}: ${file} again in ${name}`)
          seen.add(file)
        }
      }
    }
    expect(twice).toEqual([])
  })
})
