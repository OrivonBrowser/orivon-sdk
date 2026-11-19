import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// A search engine is two addresses, so there is no page to run: this holds them to what the browser accepts.
const SITE = fileURLToPath(new URL('../site/', import.meta.url))
const engine = JSON.parse(readFileSync(join(SITE, '.well-known', 'orivon.json'), 'utf8')).integrations[0]
const MAX_ADDRESS = 2048

/** The address for what a person typed: `%s` replaced by the text as a search form sends it, a space as `+`. */
const searchFor = (template: string, text: string): string => template.replace('%s', new URLSearchParams({ q: text }).toString().slice(2))

/** The rules of a search address: https, the query once and not in the host, no credentials. */
function accepted (address: string): boolean {
  if (address.length > MAX_ADDRESS || address.split('%s').length !== 2) return false
  const authority = address.slice(address.indexOf('://') + 3).split(/[/?#]/, 1)[0] ?? ''
  if (authority.includes('%s')) return false
  const url = new URL(address.replace('%s', 'x'))
  return url.protocol === 'https:' && url.username === '' && url.password === '' && url.hostname !== ''
}

describe('{{name}}', () => {
  it('has a search address the browser accepts', () => {
    expect(accepted(engine.url)).toBe(true)
  })

  it('has a suggestions address the browser accepts, when it names one', () => {
    if (engine.suggest !== undefined) expect(accepted(engine.suggest)).toBe(true)
  })

  it('sends what a person typed to the engine as a search form would, and never lets it choose the host', () => {
    const host = new URL(engine.url.replace('%s', 'x')).host
    const sent = new URL(searchFor(engine.url, 'orivon browser'))
    expect(sent.host).toBe(host)
    expect(sent.pathname + sent.search).toContain('orivon+browser')
    expect(new URL(searchFor(engine.url, 'evil.example/path?x=1#y')).host).toBe(host)
  })
})
