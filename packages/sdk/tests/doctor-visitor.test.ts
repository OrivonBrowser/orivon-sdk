// `doctor` holds the visitor page's five files in a project to the files of the installed `@orivon/site`, as it holds the vendored runtime:
// one row for the folder, which names the files that differ or are missing and says how to refresh them.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { VISITOR_FILES, VISITOR_FOLDER, visitorBytes } from '../src/bundle/visitor.ts'
import { doctorChecks } from '../src/commands/doctor.ts'
import type { Check } from '../src/commands/doctor.ts'
import * as words from '../src/words.ts'
import { TABLE } from './support.ts'

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** A project folder with the project file `config` and the visitor page's files in `site`, each as the package holds it. */
function project (config: object, site: string): string {
  const root = mkdtempSync(join(tmpdir(), 'orivon-sdk-doctor-visitor-'))
  folders.push(root)
  writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify(config))
  mkdirSync(join(root, site, VISITOR_FOLDER), { recursive: true })
  for (const name of VISITOR_FILES) writeFileSync(join(root, site, VISITOR_FOLDER, name), visitorBytes(name))
  return root
}
const rows = (root: string): Check[] => doctorChecks({ cwd: root, env: { PATH: '' }, entries: TABLE }).filter((check) => check.what === words.doctorVisitor)

describe('the Visitor page row of doctor', () => {
  it('is ok when the five files are the package\'s own, and has no row for a project that has no such folder', () => {
    expect(rows(project({ sdk: 1 }, 'site'))).toEqual([{ level: 'ok', what: words.doctorVisitor, detail: words.doctorVisitorSame('site/orivon-gate') }])
    const bare = project({ sdk: 1 }, 'site')
    rmSync(join(bare, 'site', VISITOR_FOLDER), { recursive: true })
    expect(rows(bare)).toEqual([])
  })

  it('names the file that was edited, and says to copy the five files again', () => {
    const root = project({ sdk: 1 }, 'site')
    writeFileSync(join(root, 'site', VISITOR_FOLDER, 'gate.js'), `${visitorBytes('gate.js').toString('utf8')} `)
    const [row, ...rest] = rows(root)
    expect(rest).toEqual([])
    expect(row).toEqual({ level: 'warn', what: words.doctorVisitor, detail: words.doctorVisitorDiffers('site/orivon-gate', ['gate.js'], [], false) })
    expect(row?.detail).toBe("site/orivon-gate/: gate.js differs from the SDK's own copy: copy the five files again from the gate/ folder of @orivon/site")
  })

  it('names every file that differs and every one that is missing, in the order of the five', () => {
    const root = project({ sdk: 1 }, 'site')
    writeFileSync(join(root, 'site', VISITOR_FOLDER, 'gate.css'), 'a {}')
    writeFileSync(join(root, 'site', VISITOR_FOLDER, 'core.js'), '')
    rmSync(join(root, 'site', VISITOR_FOLDER, 'noscript.html'))
    expect(rows(root)).toEqual([{ level: 'warn', what: words.doctorVisitor, detail: words.doctorVisitorDiffers('site/orivon-gate', ['core.js', 'gate.css'], ['noscript.html'], false) }])
    expect(rows(root)[0]?.detail).toBe("site/orivon-gate/: core.js and gate.css differ from the SDK's own copy and noscript.html is missing: copy the five files again from the gate/ folder of @orivon/site")
  })

  it('looks in the folder the project says, and in out/site with a build, where it says to build again', () => {
    expect(rows(project({ sdk: 1, site: 'web' }, 'web'))[0]?.detail).toBe(words.doctorVisitorSame('web/orivon-gate'))
    const built = project({ sdk: 1, build: { command: 'vite build', output: 'dist' } }, 'out/site')
    expect(rows(built)[0]?.detail).toBe(words.doctorVisitorSame('out/site/orivon-gate'))
    writeFileSync(join(built, 'out/site', VISITOR_FOLDER, 'gate.js'), '')
    expect(rows(built)[0]?.detail).toBe("out/site/orivon-gate/: gate.js differs from the SDK's own copy: run orivon-sdk build again")
  })
})
