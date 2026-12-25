// What `check` says of what the visitor page shows of a site with no `build`, whose pages are the developer's own: a hint on a page whose tag
// lacks an attribute for a key `gate` holds (the title, the description, the icon or the background picture), with the attributes to add; a
// warning where the tag names a picture the folder of the visitor page lacks; and the tags it suggests for a page with none carry the four.
import { describe, expect, it } from 'vitest'
import { VISITOR_FILES, VISITOR_FOLDER, visitorBytes, visitorOptions, visitorSettingsOf, visitorTags } from '../src/bundle/visitor.ts'
import { fitPage } from '../src/bundle/page.ts'
import { checkManifest } from '../src/commands/check.ts'
import { loadCompat } from '../src/compat.ts'
import { hint, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import { gateOf, parseProjectText } from '../src/project.ts'
import type { ProjectSettings } from '../src/project.ts'
import * as words from '../src/words.ts'
import { REAL, memorySite } from './support.ts'

const MANIFEST = { orivonApiVersion: 0, id: 'plain-site', name: 'Plain', version: '0.1.0', entry: 'index.html', capabilities: {} }
const BARE = '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>t</title>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n</head>\n<body>\n</body>\n</html>\n'
const GATE = { title: 'Acme', description: 'A shop.', icon: '.orivon/visitor-page/icon.png', background: '.orivon/visitor-page/background.svg' }
const FILES = Object.fromEntries(VISITOR_FILES.map((name) => [`${VISITOR_FOLDER}/${name}`, visitorBytes(name)]))
const PICTURES = { [`${VISITOR_FOLDER}/site-icon.png`]: 'png', [`${VISITOR_FOLDER}/site-background.svg`]: '<svg/>' }

const configOf = (project: Record<string, unknown>): ProjectSettings => parseProjectText(JSON.stringify({ site: 'site', ...project })).settings as ProjectSettings
/** The page carrying the visitor page with the tag attributes of `gate`, as `build` would place it. */
const carrying = (gate: Record<string, unknown>): string => fitPage(BARE, 'index.html', visitorOptions(visitorSettingsOf(gateOf(configOf({ gate })), false))).text

async function findingsFor (files: Record<string, string | Buffer>, project: Record<string, unknown>): Promise<Finding[]> {
  const site = memorySite({ '.well-known/orivon.json': JSON.stringify(MANIFEST), ...files })
  const found = (await checkManifest({ manifest: MANIFEST, site, config: configOf(project), entries: loadCompat(), target: REAL, scoreHints: false })).findings
  return found.filter((one) => /visitor page/.test(one.what))
}

describe('check of a site with no build whose gate names what the page shows', () => {
  it('says nothing of a page whose tag carries the four, with the pictures in the folder', async () => {
    expect(await findingsFor({ 'index.html': carrying(GATE), ...FILES, ...PICTURES }, { gate: GATE })).toEqual([])
  })

  it('hints on a page whose tag lacks them, with the attributes to add as build would write them', async () => {
    const found = await findingsFor({ 'index.html': carrying({}), ...FILES }, { gate: GATE })
    expect(found).toEqual([hint('index.html', words.pageVisitorInvite(' data-title="Acme" data-description="A shop." data-icon="site-icon.png" data-background="site-background.svg"', ['site-icon.png', 'site-background.svg']))])
  })

  it('names only the attributes the tag lacks, and asks for no picture of a key gate does not hold', async () => {
    const found = await findingsFor({ 'index.html': carrying({ title: 'Acme' }), ...FILES }, { gate: { title: 'Acme', description: 'A shop.' } })
    expect(found).toEqual([hint('index.html', words.pageVisitorInvite(' data-description="A shop."', []))])
  })

  it('asks for nothing where gate holds none of the four, as before', async () => {
    expect(await findingsFor({ 'index.html': carrying({}), ...FILES }, { gate: 'card' })).toEqual([])
  })

  it('warns where the tag names a picture the folder of the visitor page lacks', async () => {
    expect(await findingsFor({ 'index.html': carrying(GATE), ...FILES }, { gate: GATE })).toEqual([
      warning('index.html', words.reachVisitorFileMissing(`${VISITOR_FOLDER}/site-icon.png`)),
      warning('index.html', words.reachVisitorFileMissing(`${VISITOR_FOLDER}/site-background.svg`))
    ])
  })

  it('suggests, for a page with none of it, the two tags with the four', async () => {
    const found = await findingsFor({ 'index.html': BARE, ...FILES }, { gate: GATE })
    expect(found).toEqual([hint('index.html', words.pageNoVisitor(visitorTags('', visitorSettingsOf(gateOf(configOf({ gate: GATE })), false))))])
    expect(found[0]?.what).toContain('data-icon="site-icon.png"')
  })

  it('words the hint as it reads', () => {
    expect(words.pageVisitorInvite(' data-title="Acme"', ['site-icon.png'])).toBe('its visitor page shows its own title, description and pictures in place of those gate in orivon.json names: add data-title="Acme" to the tag that loads orivon-gate/gate.js, and copy site-icon.png into orivon-gate/ from the paths gate names')
    expect(words.pageVisitorInvite(' data-title="Acme"', [])).toBe('its visitor page shows its own title, description and pictures in place of those gate in orivon.json names: add data-title="Acme" to the tag that loads orivon-gate/gate.js')
  })
})
