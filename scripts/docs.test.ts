// What the pages under docs/ promise, held to the code they describe: each page exists and opens with who it is for, cli.md has a
// section for every command `help` lists, the two tables of types-and-codes.md are the compatibility table's, and the numbers of
// debugging.md are the page runtime's.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './lib.ts'
import { HELP_ROWS } from '../packages/sdk/src/words.ts'

const PAGES = ['getting-started', 'manifest', 'types-and-codes', 'hosting', 'testing', 'debugging', 'publishing', 'getting-judged', 'versioning', 'cli', 'templates']

const read = (path: string): Promise<string> => readFile(join(REPO_ROOT, path), 'utf8')
const page = (name: string): Promise<string> => read(`docs/${name}.md`)

interface CompatEntry {
  integrationTypes: string[]
  officialCodes: string[]
}

describe('the pages of docs/', () => {
  it.each(PAGES)('%s.md has a title and then one sentence that says who the page is for', async (name) => {
    const [title, blank, sentence, next] = (await page(name)).split('\n')
    expect(title, name).toMatch(/^# \S/)
    expect(blank).toBe('')
    expect(sentence, name).toMatch(/^For (?:(?!\. ).)+\.$/)
    expect(next, name).toBe('')
  })

  it('are the eleven pages and no other', async () => {
    const { readdir } = await import('node:fs/promises')
    expect((await readdir(join(REPO_ROOT, 'docs'))).sort()).toEqual(PAGES.map((name) => `${name}.md`).sort())
  })

  it('are ASCII prose: no section sign, no typographic dash or quote', async () => {
    for (const name of PAGES) {
      const text = await page(name)
      const found = [...text].filter((char) => char.charCodeAt(0) > 127 && char !== '·')
      expect(found, name).toEqual([])
    }
  })
})

describe('cli.md', () => {
  it.each(HELP_ROWS)('has a section for %s with the usage and the description `help` prints', async (usage, what) => {
    const text = await page('cli')
    const name = usage.split(' ')[0] as string
    const at = text.indexOf(`\n## \`${name}\`\n`)
    expect(at, name).toBeGreaterThan(-1)
    const section = text.slice(at, text.indexOf('\n## ', at + 1))
    expect(section).toContain(`\n\`\`\`\norivon-sdk ${usage}\n\`\`\`\n`)
    expect(section).toContain(`\n> ${what}\n`)
  })

  it('has a section for no command `help` does not list', async () => {
    const sections = [...(await page('cli')).matchAll(/^## `([a-z]+)`$/gm)].map((match) => match[1])
    expect(sections).toEqual(HELP_ROWS.map(([usage]) => usage.split(' ')[0]))
  })
})

describe('types-and-codes.md', () => {
  async function newest (): Promise<CompatEntry> {
    const table = JSON.parse(await read('packages/standards/generated/compat.json')) as { entries: CompatEntry[] }
    return table.entries.at(-1) as CompatEntry
  }
  const firstCells = (text: string, pattern: RegExp): string[] => [...text.matchAll(pattern)].map((match) => match[1] as string)

  it('lists the integration types of the newest compatibility entry, and no other', async () => {
    const found = firstCells(await page('types-and-codes'), /^\| `([a-z0-9-]+)` \|/gm)
    expect([...found].sort()).toEqual([...(await newest()).integrationTypes].sort())
  })

  it('lists the official codes of the newest compatibility entry, and no other', async () => {
    const found = firstCells(await page('types-and-codes'), /^\| `([A-Z][A-Z0-9_]+_[0-9]+_[0-9]+)` \|/gm)
    expect([...found].sort()).toEqual([...(await newest()).officialCodes].sort())
  })
})

describe('debugging.md', () => {
  it('states the relay budget and the progress cut the page runtime keeps to', async () => {
    const runtime = await read('packages/integration/src/index.js')
    const number = (name: string): string => new RegExp(`const ${name} = ([0-9_]+)`).exec(runtime)?.[1]?.replace(/_/g, '') ?? 'missing'
    const text = await page('debugging')
    expect(text).toContain(`${number('RELAY_LINES_PER_MINUTE')} lines in a minute`)
    expect(text).toContain(`${number('RELAY_LINE_CHARS')} characters`)
    expect(text).toContain(`${number('PROGRESS_CHARS')} characters`)
    expect(number('RELAY_LINES_PER_MINUTE')).toBe('20')
  })
})
