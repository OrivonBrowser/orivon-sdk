// What `withOrivon` sets so that Turbopack writes fewer chunks: its chunking weights, on a Next.js that takes them, where the
// configuration has none of its own.
import { describe, expect, it } from 'vitest'
import { withOrivon } from '../src/adapters/next-config.ts'
import { FEWER_CHUNKS, fewerChunks, nextVersionOf } from '../src/adapters/next-output.ts'
import { folderOf, smallShim } from './adapter-support.ts'

const shim = smallShim()
/** A project whose `node_modules` holds a Next.js of `version`, or none. */
const projectWith = (version?: string): string => folderOf({
  'package.json': '{ "name": "acme-shop" }',
  ...(version === undefined ? {} : { 'node_modules/next/package.json': JSON.stringify({ name: 'next', version }) })
})

describe('withOrivon, for fewer chunks', () => {
  it('sets Turbopack\'s chunking weights on Next.js 16.5 and later, beside the developer\'s other experimental settings', () => {
    const settings = withOrivon({ output: 'export', experimental: { inlineCss: true } }, { shim, project: projectWith('16.5.1') }) as Record<string, unknown>
    expect(settings['experimental']).toEqual({ inlineCss: true, turbopackChunking: FEWER_CHUNKS })
    expect((withOrivon({}, { shim, project: projectWith('17.0.0') }) as Record<string, unknown>)['experimental']).toEqual({ turbopackChunking: FEWER_CHUNKS })
  })

  it('keeps the developer\'s own chunking weights as written', () => {
    const own = { experimental: { turbopackChunking: { minChunkSize: 5 } } }
    expect((withOrivon(own, { shim, project: projectWith('16.5.1') }) as Record<string, unknown>)['experimental']).toEqual({ turbopackChunking: { minChunkSize: 5 } })
  })

  it('sets nothing on a Next.js before 16.5, nor where no Next.js is installed', () => {
    expect(Object.keys(withOrivon({ output: 'export' }, { shim, project: projectWith('16.4.6') }))).not.toContain('experimental')
    expect(Object.keys(withOrivon({ output: 'export' }, { shim, project: projectWith() }))).not.toContain('experimental')
    expect(fewerChunks({}, '15.5.0')).toEqual({})
    expect(fewerChunks({}, undefined)).toEqual({})
  })

  it('reads the version of the Next.js installed for the project', () => {
    expect(nextVersionOf(projectWith('16.5.1'))).toBe('16.5.1')
    expect(nextVersionOf(projectWith())).toBeUndefined()
  })
})
