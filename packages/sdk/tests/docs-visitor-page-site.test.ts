// docs/visitor-page-site.md, held to the code it describes: the limits and the pictures of the four keys of `gate`, the project file and the tag it
// shows, what `init` passes over and writes into .gitignore, and the markup `gate.js` draws, read from the fake page the gate's own tests use.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fences, page } from '../../../scripts/docs-site-support.ts'
import { visitorSettingsOf, visitorTags } from '../src/bundle/visitor.ts'
import { GATE_TEXT_MOST, LARGE_PICTURE_BYTES, PICTURE_EXTENSIONS } from '../src/bundle/visitor-pictures.ts'
import { STATE_LINES } from '../src/commands/init-ignore.ts'
import { findInvite } from '../src/commands/init-visitor-find.ts'
import { gateOf, parseProjectText } from '../src/project.ts'
import type { ProjectSettings } from '../src/project.ts'
import { loadPage } from '../../site/tests/gate-dom.ts'
import type { FakeElement } from '../../site/tests/gate-dom.ts'
import { temporary } from './bundle-support.ts'

const text = (): Promise<string> => page('visitor-page-site')

describe('visitor-page-site.md, the four keys', () => {
  it('names the limits of the text and the pictures the visitor page takes, and the size check and build warn of', async () => {
    const said = await text()
    expect(said).toContain(`of at most ${String(GATE_TEXT_MOST.title)} and ${String(GATE_TEXT_MOST.description)} characters`)
    expect(said).toContain(`ending in ${PICTURE_EXTENSIONS.slice(0, -1).map((ext) => `\`.${ext}\``).join(', ')} or \`.${PICTURE_EXTENSIONS.at(-1) as string}\``)
    expect(LARGE_PICTURE_BYTES).toBe(1024 * 1024)
    expect(said).toContain('one over 1 MiB is a warning of `check` and `build`')
  })

  it('shows a project file the reader takes with no finding, and the tag build writes from it', async () => {
    const [project, tag] = fences(await text()).filter((fence) => fence.lang === 'json' || fence.lang === 'html')
    const read = parseProjectText(project?.body ?? '')
    expect(read.findings).toEqual([])
    const gate = gateOf(read.settings as ProjectSettings)
    expect(tag?.body.trim()).toBe(visitorTags('', visitorSettingsOf(gate, false)))
  })
})

describe('visitor-page-site.md, what init writes', () => {
  it('passes over the titles it names, which a framework writes into every new project', async () => {
    const said = await text()
    const named = [...(/unless it is one a framework writes into every new project \(([^)]*)\)/.exec(said)?.[1] ?? '').matchAll(/`([^`]+)`/g)].map((match) => match[1] as string)
    expect(named.length).toBeGreaterThan(2)
    for (const title of named) {
      const root = temporary()
      writeFileSync(join(root, 'index.html'), `<!doctype html><title>${title}</title>\n`)
      expect(findInvite(root, {}, { name: 'shop' }, 'line').title, title).toBe('shop')
    }
  })

  it('names the two lines of .gitignore as init writes them', async () => {
    expect(STATE_LINES).toEqual(['.orivon/*', '!.orivon/visitor-page/'])
    expect(await text()).toContain('with two lines, `.orivon/*` and `!.orivon/visitor-page/`')
  })
})

describe('visitor-page-site.md, the markup', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  /** The fence's elements by depth: each line's first word, `tag.class`, and how far it is indented. */
  const listed = async (): Promise<Array<{ depth: number, shape: string }>> => {
    const fence = fences(await text()).find((one) => one.lang === '' && one.body.startsWith('div.page'))
    return (fence?.body ?? '').split('\n').filter((line) => line.trim() !== '').map((line) => ({ depth: (line.length - line.trimStart().length) / 2, shape: (line.trim().split(/\s+/)[0] as string).replace(/#.*$/, '') }))
  }
  const shape = (node: FakeElement): string => `${node.tag}.${node.getAttribute('class') ?? ''}`

  it('is the markup gate.js draws for the page, element by element, two levels deep', async () => {
    const drawn = loadPage({ address: 'https://vitalik.eth.limo/', data: { title: 'Acme' } })
    drawn.parse()
    drawn.settle()
    const top = drawn.all().find((node) => node.getAttribute('class') === 'page') as FakeElement
    const rows = await listed()
    expect(rows.filter((row) => row.depth === 0).map((row) => row.shape)).toEqual([shape(top)])
    expect(rows.filter((row) => row.depth === 1).map((row) => row.shape)).toEqual(top.children.map(shape))
    const card = top.children.find((node) => node.tag === 'main') as FakeElement
    expect(rows.filter((row) => row.depth === 2).map((row) => row.shape)).toEqual(card.children.map(shape))
  })
})
