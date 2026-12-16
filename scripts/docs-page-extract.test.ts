import { describe, expect, it } from 'vitest'
import { cellsOf, readPage, readPageFrom } from './docs-page-extract.ts'
import { REPO_ROOT } from './lib.ts'
import { join } from 'node:path'

const SYNCED = join(REPO_ROOT, 'packages/sdk/tests/synced-docs')

const PAGE = `---
title: A page
---

import Example from './_examples/e.mdx';

Intro with \`npx orivon-sdk start\` inline, see [the rows](#rows) and [another page](./other#part).

## Run it {/* #run */}

\`\`\`bash
npx orivon-sdk init
\`\`\`

<Example />

{/* Hidden for later, [a link](#hidden).

## Hidden heading

\`\`\`text
hidden fence
\`\`\`

| a | b |
|---|---|
| hidden | row |
*/}

### Rows

| Name | Value |
|---|---|
| \`a | b\` | one |
| two | three
`

const EXAMPLE = `<Variant framework="vue" lang="ts" file="src/App.vue">

\`\`\`html title="App.vue"
<script setup lang="ts">
// highlight-next-line
import http from 'node:http'
let x = 1 // highlight-line
{/* highlight-next-line */}
</script>
\`\`\`

</Variant>
`

describe('readPage', () => {
  const page = readPage('p', PAGE, { Example: EXAMPLE })

  it('reads the headings with the id a trailing comment gives, and leaves a hidden heading out', () => {
    expect(page.headings.map((heading) => [heading.level, heading.text, heading.id, heading.file, heading.line])).toEqual([
      [2, 'Run it', 'run', 'p.mdx', 9],
      [3, 'Rows', null, 'p.mdx', 30]
    ])
  })

  it('reads each block with its language, title, heading and variant, the example\'s at the place the page uses it, and nothing of a hidden section', () => {
    expect(page.fences.map((fence) => [fence.lang, fence.title, fence.heading, fence.headingId, fence.file, fence.line, fence.variant])).toEqual([
      ['bash', null, 'Run it', 'run', 'p.mdx', 11, null],
      ['html', 'App.vue', 'Run it', 'run', '_examples/e.mdx', 3, { framework: 'vue', lang: 'ts', file: 'src/App.vue', example: 'Example' }]
    ])
    expect(page.fences[0]?.body).toBe('npx orivon-sdk init')
  })

  it('cuts the highlight comments out of a block, so its lines are the lines of a project made from it', () => {
    expect(page.fences[1]?.body).toBe("<script setup lang=\"ts\">\nimport http from 'node:http'\nlet x = 1\n</script>")
  })

  it('reads a table as header and rows, with each row\'s line, and keeps a bar inside backticks in its cell and a row with no closing bar', () => {
    expect(page.tables).toEqual([{ heading: 'Rows', headingId: null, file: 'p.mdx', line: 32, header: ['Name', 'Value'], rows: [['`a | b`', 'one'], ['two', 'three']], lines: [34, 35] }])
    expect(cellsOf('| `x` | y |')).toEqual(['`x`', 'y'])
  })

  it('reads the inline code spans with their heading, and none of a block\'s', () => {
    expect(page.inlineCode).toEqual([{ text: 'npx orivon-sdk start', heading: '', file: 'p.mdx', line: 7 }])
  })

  it('reads the links to a heading or to another page of the section, with their lines, and none of a hidden section', () => {
    expect(page.links).toEqual([{ target: '#rows', file: 'p.mdx', line: 7 }, { target: './other#part', file: 'p.mdx', line: 7 }])
  })
})

describe('the pages of the documentation, as synced', () => {
  it('reads the five pages whole: their blocks, their tables and the examples they import', async () => {
    const counts: Record<string, [number, number, number]> = {}
    for (const name of ['web3sites', 'frameworks', 'orivon-functions', 'port-an-app', 'supported-functions']) {
      const page = await readPageFrom(SYNCED, name)
      counts[name] = [page.fences.length, page.tables.length, page.headings.length]
    }
    expect(counts).toEqual({ 'web3sites': [26, 5, 13], 'frameworks': [5, 5, 6], 'orivon-functions': [8, 3, 6], 'port-an-app': [10, 3, 11], 'supported-functions': [0, 0, 2] })
  })

  it('gives each example block its variant, and the first example\'s React block the file the page names', async () => {
    const page = await readPageFrom(SYNCED, 'web3sites')
    const variants = page.fences.filter((fence) => fence.variant !== null)
    expect(variants.length).toBe(18)
    expect(variants.map((fence) => fence.variant?.example)).toEqual([...Array(6).fill('FirstApp'), ...Array(6).fill('NodeModules'), ...Array(6).fill('ElectronModules')])
    expect(variants[0]).toMatchObject({ heading: 'Your first Web3site', variant: { framework: 'react', lang: null, file: 'src/App.tsx' } })
    expect(variants[0]?.body.split('\n')[1]).toBe("import http from 'node:http'")
  })

  it('leaves the sections a page hides unread, and keeps the heading ids a page writes', async () => {
    const page = await readPageFrom(SYNCED, 'orivon-functions')
    expect(page.headings.map((heading) => heading.id).filter((id) => id !== null)).toEqual(['fetch', 'resolve', 'askcrypto', 'askaddress', 'askaddresses', 'getstandards'])
    expect(page.fences.map((fence) => fence.body).join('\n')).not.toContain('orivon.pay')
    expect(page.fences.map((fence) => fence.body).join('\n')).not.toContain('integrate')
    expect(page.links.map((link) => link.target)).toEqual(['#fetch', '#resolve', '#askcrypto', '#askaddress', '#askaddresses', '#getstandards'])
  })
})
