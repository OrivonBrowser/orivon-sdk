import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { TEMPLATES_ROOT } from '../src/scaffold.ts'

const read = (path: string): string => readFileSync(join(TEMPLATES_ROOT, 'component-rust', path), 'utf8')

describe('the component-rust template', () => {
  it('ships a name resolver without onTheFly, which never serves the browser\'s own lookups', () => {
    const manifest = JSON.parse(read('site/.well-known/orivon.json').replaceAll(/\{\{[A-Za-z]+\}\}/g, 'x')) as { integrations: Record<string, unknown>[] }
    expect(manifest.integrations).toHaveLength(1)
    expect(manifest.integrations[0]?.['type']).toBe('name-resolution')
    expect(Object.keys(manifest.integrations[0] as object)).not.toContain('onTheFly')
  })

  it('says in its README that onTheFly is added only if wanted, and what it would not do', () => {
    const text = read('README.md').replace(/\s+/g, ' ')
    expect(text).toContain('`onTheFly` only if you add it')
    expect(text).toContain('does not serve the browser\'s own lookups')
  })
})
