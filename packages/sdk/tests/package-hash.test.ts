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

  it('is the same for two checkouts that built their bundle at different times', () => {
    const one = temporary()
    const two = temporary()
    const source = { 'site.js': 'export default {}\n', 'build/bundle.js': 'export {}\n', 'src/a.ts': 'export {}\n' }
    writeFiles(one, { ...source, 'dist/stamp.json': '{"stamp":"here"}', 'build/protocols/x.xml': '<a/>' })
    writeFiles(two, { ...source, 'dist/stamp.json': '{"stamp":"there"}', 'dist-coverage/x.js': 'y' })
    expect(packageHash(two)).toBe(packageHash(one))
    writeFiles(two, { 'src/a.ts': 'changed\n' })
    expect(packageHash(two)).not.toBe(packageHash(one))
  })

  it('counts dist/ in a package that holds only what was built', () => {
    const root = temporary()
    writeFiles(root, { 'dist/lib.js': 'a' })
    const first = packageHash(root)
    writeFiles(root, { 'dist/lib.js': 'b' })
    expect(packageHash(root)).not.toBe(first)
  })
})
