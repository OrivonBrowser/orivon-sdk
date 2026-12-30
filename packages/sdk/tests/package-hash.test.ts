// What tells one copy of a plugin from another: its files, but not its tests.
import { describe, expect, it } from 'vitest'
import { packageHash } from '../src/plugins/package-hash.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { temporary } from './bundle-support.ts'

describe('the digest of a plugin', () => {
  it('changes with a file it runs, not with a test beside it', () => {
    const root = temporary()
    writeFiles(root, { 'site.js': 'export default {}\n', 'package.json': '{}' })
    const first = packageHash(root)
    writeFiles(root, { 'tests/probes/a.test.ts': 'x', 'test/b.js': 'y' })
    expect(packageHash(root)).toBe(first)
    writeFiles(root, { 'lib/tests/c.js': 'used' })
    expect(packageHash(root)).not.toBe(first)
  })
})
