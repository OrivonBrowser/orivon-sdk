// `orivon-sdk linux <subcommand>`, with a stand-in for the builder, and the display's files where the SDK places them.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { temporary, run } from './bundle-support.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { runLinux } from '../src/commands/linux.ts'
import { LINUX_NAME } from '../src/linux/names.ts'
import type { LinuxTool } from '../src/linux/parts.ts'
import { NOTHING_BUILT } from '../src/plugins/build.ts'
import { placePlugins, placedPaths } from '../src/plugins/place.ts'
import { servedPlugins } from '../src/plugins/site.ts'

function called () {
  const calls: unknown[][] = []
  const tool = {
    environment: async () => ({ ORIVON_KIT: "/k'it" }),
    pkgConfig: async (...args: unknown[]) => { calls.push(['pkg-config', ...args]); return 3 },
    addLibs: async (...args: unknown[]) => { calls.push(['add', ...args]) },
    listLibs: () => [{ name: 'gtk4', kinds: ['fork'], added: ['fork'], about: 'GTK 4' }],
    copyData: async (...args: unknown[]) => { calls.push(['data', ...args]) }
  } as unknown as LinuxTool
  return { calls, tool: async () => tool }
}

async function linux (argv: string[], env: NodeJS.ProcessEnv = {}) {
  const out: string[] = []
  const err: string[] = []
  const { calls, tool } = called()
  const code = await runLinux(argv, { cwd: '/p', env, out: (line) => out.push(line), err: (line) => err.push(line) }, tool)
  return { code, out, err, calls }
}

describe('linux', () => {
  it('prints an environment a shell can eval', async () => {
    expect((await linux(['env'])).out).toEqual(["export ORIVON_KIT='/k'\\''it'"])
  })

  it('passes pkg-config its own flags and ends as it does', async () => {
    const ran = await linux(['pkg-config', '--cflags', '--libs', 'gtk4'], { ORIVON_BUILD: 'fork' })
    expect(ran.code).toBe(3)
    expect(ran.calls).toEqual([['pkg-config', ['--cflags', '--libs', 'gtk4'], 'fork']])
  })

  it('adds, lists and copies', async () => {
    expect((await linux(['libs', 'add', 'gtk4', '--from', '/f', '--kind', 'fork'])).calls[0]?.slice(0, 2)).toEqual(['add', ['gtk4']])
    expect((await linux(['libs', 'list'])).out.join()).toContain('added (fork)')
    expect((await linux(['data', 'gtk4', 'out'])).calls).toEqual([['data', ['gtk4'], '/p/out', undefined]])
  })

  it('says how a wrong line is written', async () => {
    expect((await linux(['nothing'])).code).toBe(2)
    expect((await linux(['data', 'gtk4'])).code).toBe(2)
    expect((await linux(['record'])).code).toBe(2)
  })

  it('is in the command line', async () => {
    expect((await run(temporary(), {}, 'linux')).code).toBe(2)
  })
})

describe('the display in a site', () => {
  const built = { ...NOTHING_BUILT, files: new Map([[LINUX_NAME, new Map([['app.json', Buffer.from('{}')]])], ['other', new Map([['a.js', Buffer.from('1')]])]]) }

  it('stands in orivon-linux/, beside the plugins\' own folder', () => {
    const root = temporary()
    writeFiles(root, { 'orivon-linux/old': 'x' })
    expect(placePlugins(root, built).findings).toEqual([])
    expect(readFileSync(join(root, 'orivon-linux/app.json'), 'utf8')).toBe('{}')
    expect(existsSync(join(root, 'orivon-plugins/other/a.js'))).toBe(true)
    expect(existsSync(join(root, 'orivon-linux/old'))).toBe(false)
    expect(placedPaths(built)).toEqual(['orivon-linux/app.json', 'orivon-plugins/other/a.js'])
  })

  it('is served from there under start', async () => {
    const served = servedPlugins()
    served.take(built)
    expect((await served.answer('/orivon-linux/app.json'))?.status).toBe(200)
    expect(served.answer('/orivon-linux/nothing')).toBeUndefined()
  })
})
