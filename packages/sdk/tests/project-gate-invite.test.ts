// The four keys of `gate` that say what the visitor page shows of the site: the title and the description as typed, and the icon and the
// background picture as paths from the folder of orivon.json, each refused as the other keys are, and the pictures held to files of the project.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { gateOf, loadProject, parseProjectText } from '../src/project.ts'
import type { ProjectSettings } from '../src/project.ts'
import { problem } from '../src/findings.ts'
import * as words from '../src/words.ts'

const only = (project: Record<string, unknown>): string[] => parseProjectText(JSON.stringify(project)).findings.map((finding) => finding.what)
const read = (project: Record<string, unknown>): ProjectSettings | undefined => parseProjectText(JSON.stringify(project)).settings
const INVITE = { title: 'Acme shop', description: 'Buy and sell with no middleman.', icon: '.orivon/visitor-page/icon.png', background: '.orivon/visitor-page/background.svg' }

/** A project folder with `orivon.json` and the files given, each path from the folder. */
function folder (project: Record<string, unknown>, files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'orivon-gate-invite-'))
  writeFileSync(join(dir, 'orivon.json'), JSON.stringify(project))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  return dir
}

describe('the four keys of gate', () => {
  it('are kept as written, beside the mode, the address and the mount, and the bare mode word still reads', () => {
    expect(read({ gate: INVITE })?.gate).toEqual(INVITE)
    expect(read({ gate: { mode: 'card', address: 'shop.eth', ...INVITE } })?.gate).toEqual({ mode: 'card', address: 'shop.eth', ...INVITE })
    expect(read({ gate: 'card' })?.gate).toBe('card')
  })

  it('reach build as gateOf gives them, with the mode taken', () => {
    expect(gateOf(read({ gate: INVITE }) as ProjectSettings)).toEqual({ mode: 'page', ...INVITE })
    expect(gateOf(read({ gate: { title: 'Acme' } }) as ProjectSettings)).toEqual({ mode: 'page', title: 'Acme' })
  })

  it('take a title of 80 characters and a description of 300, counted as characters, not as the units of a string', () => {
    const face = '\u{1F600}'
    expect(read({ gate: { title: face.repeat(80), description: 'd'.repeat(300) } })?.gate).toEqual({ title: face.repeat(80), description: 'd'.repeat(300) })
  })

  it('refuse a title or a description that is no text, is empty, is too long or holds a line break', () => {
    for (const title of [5, '', '   ', 'x'.repeat(81), 'Acme\nshop', 'Acme\r\nshop', 'Acme\u2028shop']) {
      expect(only({ gate: { title } }), JSON.stringify(title)).toEqual([words.projectGateText('gate.title', 80, title)])
    }
    for (const description of [false, 'x'.repeat(301), 'one\ntwo']) {
      expect(only({ gate: { description } }), JSON.stringify(description)).toEqual([words.projectGateText('gate.description', 300, description)])
    }
  })

  it('refuse a picture that is no path inside the project, or has an extension the visitor page does not take', () => {
    for (const icon of [5, '', '/home/me/icon.png', '../icon.png', 'a/../icon.png', 'a\\icon.png', 'https://example.com/icon.png', 'favicon.ico', 'icon.bmp', 'icon', '.orivon/visitor-page/']) {
      expect(only({ gate: { icon } }), JSON.stringify(icon)).toEqual([words.projectGatePicture('gate.icon', icon)])
    }
    expect(only({ gate: { background: 'bg.tiff' } })).toEqual([words.projectGatePicture('gate.background', 'bg.tiff')])
    for (const icon of ['icon.png', 'a/b/icon.JPG', 'icon.jpeg', 'icon.webp', 'icon.avif', 'icon.gif', 'icon.svg']) expect(only({ gate: { icon } }), icon).toEqual([])
  })

  it('name the four in what an unknown key of gate is said to be near', () => {
    expect(only({ gate: { titel: 'Acme' } })).toEqual([words.projectExtraKey('gate', 'titel', 'title')])
  })
})

describe('the pictures as files of the project', () => {
  it('are taken when each is a file inside the project', () => {
    const dir = folder({ gate: INVITE }, { '.orivon/visitor-page/icon.png': 'png', '.orivon/visitor-page/background.svg': '<svg/>' })
    const loaded = loadProject(dir)
    expect(loaded.findings).toEqual([])
    expect(gateOf((loaded.project as { settings: ProjectSettings }).settings)).toMatchObject({ icon: INVITE.icon, background: INVITE.background })
  })

  it('refuse a picture that is not there, or is a folder', () => {
    const dir = folder({ gate: INVITE }, { '.orivon/visitor-page/background.svg/inner.txt': 'x' })
    const loaded = loadProject(dir)
    expect(loaded.project).toBeUndefined()
    expect(loaded.findings).toEqual([problem('orivon.json', words.projectGatePictureMissing('gate.icon', INVITE.icon)), problem('orivon.json', words.projectGatePictureMissing('gate.background', INVITE.background))])
  })

  it('refuse a picture whose link leads out of the project', () => {
    const outside = mkdtempSync(join(tmpdir(), 'orivon-gate-outside-'))
    writeFileSync(join(outside, 'icon.png'), 'png')
    const dir = folder({ gate: { icon: 'icon.png' } })
    symlinkSync(join(outside, 'icon.png'), join(dir, 'icon.png'))
    expect(loadProject(dir).findings).toEqual([problem('orivon.json', words.projectGatePictureOutside('gate.icon', 'icon.png'))])
  })
})
