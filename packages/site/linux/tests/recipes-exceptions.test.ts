import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Both kinds of build have C++ exceptions. A library built to ignore them ends its program where Linux reports an error.
const root = join(import.meta.dirname, '..')

describe('the recipes keep C++ exceptions', () => {
  for (const folder of ['libs', 'programs']) {
    it(folder, () => {
      const ignoring = readdirSync(join(root, folder))
        .filter(name => name.endsWith('.sh'))
        .filter(name => readFileSync(join(root, folder, name), 'utf8').split('\n')
          .some(line => !line.startsWith('#') && line.includes('-fignore-exceptions')))
      expect(ignoring).toEqual([])
    })
  }
})
