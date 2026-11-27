// Every line `dev` prints in a project with a build that carries a value of orivon-sdk.json (the command, the address) shows what is not
// printable ASCII as its code point, as the proxy's log on the same terminal does: the file is the developer's, but a checkout of someone
// else's project is not, and a terminal acts on an escape sequence, a C1 control or a right-to-left override wherever it reads one. The
// steps of a project with no build name the site folder as it is: a developer copies that path into Orivon.
import { cpSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseArgs } from '../src/args.ts'
import { run as dev, spec } from '../src/commands/dev.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { fakeCommand, handClock, serve, siteProject, start, unusedPort } from './dev-site-support.ts'
import { FIXTURES, REAL } from './support.ts'

/** Characters a terminal acts on: an escape, a bell, a C1 control, a right-to-left override. */
const ESCAPES = '\u001b]0;title\u0007\u009b2J‮'
const printable = (lines: readonly string[]): void => { for (const line of lines) expect(line).toBe(words.withCodePoints(line)) }
const CODES = ['<U+001B>', '<U+0007>', '<U+009B>', '<U+202E>']

describe('dev in a project with a build, whose orivon-sdk.json holds characters a terminal acts on', () => {
  it('prints the command it starts and says it waits for it with the command and the address as code points', async () => {
    const port = await unusedPort()
    const command = `${fakeCommand(port, '--no-listen')} # ${ESCAPES}`
    const clock = handClock()
    const started = await start(siteProject({ command, url: `http://localhost:${String(port)}/${ESCAPES}` }), [], { clock })
    await clock.armed()
    clock.fire()
    const said = await started.line((line) => line.startsWith('Still waiting'))
    printable(started.out)
    expect(started.out[0]).toBe(words.withCodePoints(words.devStarting(command)))
    for (const code of CODES) expect(`${started.out[0] ?? ''}${said}`).toContain(code)
    await started.stop()
  })

  it('says where the dev server answers with the address as code points', async () => {
    const port = await unusedPort()
    const started = await start(siteProject({ command: `${fakeCommand(port)} # ${ESCAPES}`, url: `http://localhost:${String(port)}/${ESCAPES}` }))
    const answers = await started.line((line) => line.startsWith('Your dev server answers at'))
    printable(started.out)
    for (const code of CODES) expect(answers).toContain(code)
    await started.stop()
  })

  it('says it waits for a dev server that was not started with the address as code points', async () => {
    const port = await unusedPort()
    const clock = handClock()
    const started = await start(siteProject({ command: 'unused', url: `http://localhost:${String(port)}/${ESCAPES}` }), ['--no-run'], { clock })
    await clock.armed()
    clock.fire()
    const said = await started.line((line) => line.startsWith('Still waiting'))
    printable(started.out)
    for (const code of CODES) expect(said).toContain(code)
    const open = await serve(port)
    await started.line((line) => line.startsWith('Your dev server answers at'))
    await open.close()
    await started.stop()
  })

  it('names the command that ended before it answered with its characters as code points', async () => {
    const port = await unusedPort()
    const started = await start(siteProject({ command: `${fakeCommand(port, '--exit-code', '3')} # ${ESCAPES}`, url: `http://localhost:${String(port)}` }))
    expect(await started.done).toBe(3)
    printable(started.out)
    expect(started.out.at(-1)).toContain('<U+009B>')
    expect(started.out.at(-1)).toContain('exited with 3 before anything answered')
  })
})

describe('dev --no-watch in a project with no build, whose site folder is named with a letter outside ASCII', () => {
  it('prints the steps with the folder as it is, since a developer copies it', async () => {
    const root = temporary()
    cpSync(`${FIXTURES}pages`, root, { recursive: true })
    renameSync(join(root, 'site'), join(root, 'sité'))
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, site: 'sité' }))
    const parsed = parseArgs('dev', ['--no-watch'], spec)
    if (!parsed.ok) throw new Error(parsed.message)
    const out: string[] = []
    const code = await dev(parsed.parsed, { cwd: root, env: {}, out: (line) => out.push(line), err: () => undefined }, { table: [{ ...REAL, developerMode: true }] })
    expect(code).toBe(0)
    expect(out.join('\n')).toContain('sité')
    expect(out.join('\n')).not.toContain('<U+00E9>')
  })
})
