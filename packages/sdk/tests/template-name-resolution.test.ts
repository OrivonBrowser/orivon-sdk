import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { packFolder } from '../src/car.ts'
import { TEMPLATES_ROOT } from '../src/scaffold.ts'
import { diskSite } from '../src/site.ts'

const FOLDER = join(TEMPLATES_ROOT, 'name-resolution')
const read = (path: string): string => readFileSync(join(FOLDER, path), 'utf8')

describe('the name-resolution template', () => {
  it('ships a manifest without onTheFly, which never serves the browser\'s own lookups', () => {
    const manifest = JSON.parse(read('site/.well-known/orivon.json').replaceAll(/\{\{[A-Za-z]+\}\}/g, 'x')) as { integrations: Record<string, unknown>[] }
    expect(manifest.integrations).toHaveLength(1)
    expect(Object.keys(manifest.integrations[0] as object)).not.toContain('onTheFly')
  })

  it('answers an ipfs record first and one ipv4 address second', () => {
    const table = read('site/names.js')
    expect([...table.matchAll(/type: '([a-z0-9]+)'/g)].map((match) => match[1])).toEqual(['ipfs', 'ipv4'])
  })

  it('points the ipfs record at the CID of the sample-site folder it ships, so the same bytes make the address the README says', async () => {
    const site = diskSite(join(FOLDER, 'sample-site'))
    const packed = await packFolder(site.files().map((relative) => ({ relative, absolute: join(FOLDER, 'sample-site', relative) })))
    expect(site.files()).toEqual(['index.html'])
    expect(read('site/names.js')).toContain(`{ type: 'ipfs', value: 'ipfs://${packed.cid}' }`)
  })
})
